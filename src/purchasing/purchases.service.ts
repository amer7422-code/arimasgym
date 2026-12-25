import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { CatalogStatus, Prisma, StockMovementReason } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { InventoryService } from "../catalog/inventory.service";
import { formatQuantity } from "../catalog/inventory.rules";
import { fromDbDate, toDbDate, todayIn } from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { pageWindow } from "../common/pagination";
import type { ExpenseMethod, ExpenseStatus } from "../finance/expenses.dto";
import { ExpensesService } from "../finance/expenses.service";
import { PrismaService } from "../prisma/prisma.service";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import type {
  CancelPurchaseDto,
  CreateSupplierDto,
  ListPurchasesDto,
  PayPurchaseDto,
  PurchaseStatus,
  RecordPurchaseDto,
  UpdateSupplierDto,
} from "./purchasing.dto";
import type {
  PurchasePageResponse,
  PurchaseResponse,
  PurchaseRow,
  SupplierResponse,
  SupplierRow,
} from "./purchasing.response";
import {
  baseUnitCost,
  lineAmounts,
  nextNo,
  purchaseMoney,
  purchasedOnProblem,
  staffNames,
} from "./purchasing.rules";

// INV-01 (owner approval 2026-12-25, "ابنِ المخزون"): who the club buys from, what came in and what is still owed.
//   * Recording a purchase puts its goods on the shelf at once and moves each product's average cost. It is in the
//     branch's currency. It writes no journal entry.
//   * Paying for it is an expense (ExpensesService): in full or in parts, now or later. The branch's approval limit, the
//     open cash drawer and the ledger work as for every expense, so net profit counts a purchase when it is paid.
//   * Cancelling takes the goods back out, and is refused while a payment stands or when they are no longer all there.
//     Nothing is deleted.

type Tx = Prisma.TransactionClient;

// The expense account the payments go to; the ready category "بضاعة للبيع" uses it.
export const GOODS_ACCOUNT = "5270";
const LARGEST_TOTAL = new Prisma.Decimal("9999999999.99");
const LIVE_PAYMENTS = ["PENDING", "APPROVED"];
// Up to a hundred products move in one transaction, so it gets longer than the usual five seconds.
const TX = { timeout: 30_000, maxWait: 10_000 } as const;

const ROW_INCLUDE = {
  branch: { select: { name: true } },
  supplier: { select: { id: true, name: true } },
  payments: { select: { status: true, amount: true } },
  _count: { select: { lines: true } },
} satisfies Prisma.PurchaseInclude;
type Row = Prisma.PurchaseGetPayload<{ include: typeof ROW_INCLUDE }>;

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly expenses: ExpensesService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Suppliers ----------

  async suppliers(actor: StaffContext): Promise<SupplierRow[]> {
    const scope = actor.branchScope;
    const inScope =
      scope.kind === "all"
        ? Prisma.empty
        : scope.branchIds.length === 0
          ? Prisma.sql`AND false`
          : Prisma.sql`AND p."branch_id" IN (${Prisma.join(scope.branchIds.map((id) => Prisma.sql`${id}::uuid`))})`;
    const [suppliers, sums] = await Promise.all([
      this.prisma.supplier.findMany({
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
      }),
      this.prisma.$queryRaw<
        {
          supplier_id: string;
          currency: string;
          purchases: bigint;
          total: Prisma.Decimal;
          paid: Prisma.Decimal;
          waiting: Prisma.Decimal;
        }[]
      >`
        SELECT p."supplier_id", p."currency", COUNT(*) AS purchases, SUM(p."total") AS total,
               COALESCE(SUM(e.paid), 0) AS paid, COALESCE(SUM(e.waiting), 0) AS waiting
        FROM "purchases" p
        LEFT JOIN LATERAL (
          SELECT SUM("amount") FILTER (WHERE "status" = 'APPROVED') AS paid, SUM("amount") FILTER (WHERE "status" = 'PENDING') AS waiting
          FROM "expenses" WHERE "purchase_id" = p."id"
        ) e ON true
        WHERE p."status" = 'RECEIVED' AND p."supplier_id" IS NOT NULL ${inScope}
        GROUP BY p."supplier_id", p."currency" ORDER BY p."currency"`,
    ]);
    return suppliers.map((s) => ({
      ...supplierView(s),
      balances: sums
        .filter((b) => b.supplier_id === s.id)
        .map((b) => {
          const total = new Prisma.Decimal(b.total);
          return {
            currency: b.currency,
            purchases: Number(b.purchases),
            total: fmt(total),
            paid: fmt(new Prisma.Decimal(b.paid)),
            waiting: fmt(new Prisma.Decimal(b.waiting)),
            owed: fmt(total.minus(b.paid).minus(b.waiting)),
          };
        }),
    }));
  }

  async createSupplier(dto: CreateSupplierDto): Promise<SupplierResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNewName(tx, dto.name, null);
      const row = await tx.supplier.create({
        data: {
          name: dto.name,
          phone: dto.phone || null,
          note: dto.note || null,
        },
      });
      await this.audit.record(
        {
          action: "SUPPLIER_CREATED",
          entity: "supplier",
          entityId: row.id,
          data: { name: row.name },
        },
        tx,
      );
      return supplierView(row);
    });
  }

  // Switched off, never deleted: past purchases keep the name.
  async updateSupplier(
    id: string,
    dto: UpdateSupplierDto,
  ): Promise<SupplierResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.supplier.findUnique({ where: { id } });
      if (!before) throw new NotFoundException("Supplier not found");
      if (dto.name !== undefined) await this.assertNewName(tx, dto.name, id);
      const row = await tx.supplier.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone || null } : {}),
          ...(dto.note !== undefined ? { note: dto.note || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.audit.record(
        {
          action: "SUPPLIER_UPDATED",
          entity: "supplier",
          entityId: id,
          data: {
            before: { name: before.name, isActive: before.isActive },
            after: { name: row.name, isActive: row.isActive },
          },
        },
        tx,
      );
      return supplierView(row);
    });
  }

  // ---------- Reading ----------

  async list(
    actor: StaffContext,
    dto: ListPurchasesDto,
  ): Promise<PurchasePageResponse> {
    assertBranch(actor, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const owing = await this.prisma.$queryRaw<
      { id: string; currency: string; owed: Prisma.Decimal }[]
    >`
      SELECT p."id", p."currency", p."total" - COALESCE(SUM(e."amount"), 0) AS owed
      FROM "purchases" p LEFT JOIN "expenses" e ON e."purchase_id" = p."id" AND e."status" IN ('PENDING', 'APPROVED')
      WHERE p."branch_id" = ${dto.branchId}::uuid AND p."status" = 'RECEIVED'
      GROUP BY p."id" HAVING p."total" > COALESCE(SUM(e."amount"), 0)`;
    const text: Prisma.StringFilter<"Purchase"> | null = dto.q
      ? { contains: dto.q, mode: "insensitive" }
      : null;
    const where: Prisma.PurchaseWhereInput = {
      branchId: dto.branchId,
      ...(dto.supplierId ? { supplierId: dto.supplierId } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.owed ? { id: { in: owing.map((o) => o.id) } } : {}),
      ...(text
        ? {
            OR: [
              { purchaseNo: text },
              { supplierInvoiceNo: text },
              { supplier: { name: { contains: dto.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.purchase.count({ where }),
      this.prisma.purchase.findMany({
        where,
        include: ROW_INCLUDE,
        orderBy: [
          { purchasedOn: "desc" },
          { recordedAt: "desc" },
          { id: "asc" },
        ],
        skip,
        take,
      }),
    ]);
    const owed = new Map<
      string,
      { amount: Prisma.Decimal; purchases: number }
    >();
    for (const o of owing) {
      const sum = owed.get(o.currency) ?? { amount: ZERO, purchases: 0 };
      owed.set(o.currency, {
        amount: sum.amount.plus(o.owed),
        purchases: sum.purchases + 1,
      });
    }
    return {
      items: rows.map(rowView),
      total,
      page,
      pageSize,
      owed: [...owed].map(([currency, o]) => ({
        currency,
        amount: fmt(o.amount),
        purchases: o.purchases,
      })),
    };
  }

  async get(actor: StaffContext, id: string): Promise<PurchaseResponse> {
    return this.one(this.prisma, actor, id);
  }

  // ---------- Recording, paying and cancelling ----------

  async record(
    actor: StaffContext,
    dto: RecordPurchaseDto,
    now = new Date(),
  ): Promise<PurchaseResponse> {
    assertBranch(actor, dto.branchId);
    const ids = dto.lines.map((line) => line.productId);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException("Write each product once");
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findUnique({
        where: { id: dto.branchId },
      });
      if (!branch?.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      const problem = purchasedOnProblem(
        dto.purchasedOn,
        todayIn(branch.timezone, now),
      );
      if (problem) throw new BadRequestException(problem);
      const { fields } = await loadScreenLayout(tx, "inventory");
      if (fields.supplier === "REQUIRED" && !dto.supplierId)
        throw new BadRequestException(
          "Choose the supplier (inventory settings)",
        );
      if (fields.supplierInvoiceNo === "REQUIRED" && !dto.supplierInvoiceNo)
        throw new BadRequestException(
          "Write the number on the supplier's invoice (inventory settings)",
        );
      if (fields.note === "REQUIRED" && !dto.note)
        throw new BadRequestException("Write a note (inventory settings)");
      if (dto.supplierId) {
        const supplier = await tx.supplier.findUnique({
          where: { id: dto.supplierId },
          select: { isActive: true },
        });
        if (!supplier?.isActive)
          throw new BadRequestException("Unknown or switched-off supplier");
      }

      const products = await tx.product.findMany({
        where: { id: { in: ids }, branchId: branch.id },
        include: {
          unitOptions: {
            where: { forPurchase: true },
            select: { unitId: true, factor: true },
          },
        },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      const lines = dto.lines.map((line, index) => {
        const product = byId.get(line.productId);
        if (!product || product.status !== CatalogStatus.ACTIVE)
          throw new BadRequestException(
            "Every product must be active and in this branch",
          );
        if (product.currency !== branch.currency)
          throw new ConflictException(
            `${product.name} is priced in ${product.currency}, not the branch's ${branch.currency}`,
          );
        const factor =
          line.unitId === product.baseUnitId
            ? new Prisma.Decimal(1)
            : product.unitOptions.find((o) => o.unitId === line.unitId)?.factor;
        if (!factor)
          throw new BadRequestException(
            `${product.name} is not bought in that unit`,
          );
        const quantity = new Prisma.Decimal(line.quantity);
        const unitCost = toMoney(line.unitCost);
        const amounts = lineAmounts(quantity, factor, unitCost);
        if (amounts.baseQuantity.lte(0))
          throw new BadRequestException(
            "Every quantity must be greater than zero",
          );
        return {
          lineNo: index + 1,
          product,
          unitId: line.unitId,
          factor,
          quantity,
          unitCost,
          ...amounts,
          openingQuantity: line.openingQuantity,
        };
      });
      const total = lines.reduce((sum, line) => sum.plus(line.lineTotal), ZERO);
      if (total.greaterThan(LARGEST_TOTAL))
        throw new BadRequestException("The total is too large");

      const id = randomUUID();
      const purchaseNo = await nextNo(tx, branch, "purchase", "PUR");
      await tx.purchase.create({
        data: {
          id,
          branchId: branch.id,
          purchaseNo,
          supplierId: dto.supplierId ?? null,
          supplierInvoiceNo: dto.supplierInvoiceNo || null,
          purchasedOn: toDbDate(dto.purchasedOn),
          currency: branch.currency,
          total,
          note: dto.note || null,
          recordedById: actor.userId,
          recordedAt: now,
          lines: {
            create: lines.map((l) => ({
              lineNo: l.lineNo,
              productId: l.product.id,
              unitId: l.unitId,
              factor: l.factor,
              quantity: l.quantity,
              baseQuantity: l.baseQuantity,
              unitCost: l.unitCost,
              lineTotal: l.lineTotal,
            })),
          },
        },
      });
      for (const l of [...lines].sort((a, b) =>
        a.product.id.localeCompare(b.product.id),
      )) {
        await this.inventory.goodsIn(tx, {
          branchId: branch.id,
          productId: l.product.id,
          name: l.product.name,
          quantity: l.baseQuantity,
          reason: StockMovementReason.RECEIVED,
          unitCost: baseUnitCost(l),
          openingQuantity: l.openingQuantity,
          note: purchaseNo,
          actorUserId: actor.userId,
          purchaseId: id,
        });
      }
      await this.audit.record(
        {
          action: "PURCHASE_RECORDED",
          entity: "purchase",
          entityId: id,
          branchId: branch.id,
          data: {
            purchaseNo,
            supplierId: dto.supplierId ?? null,
            total: fmt(total),
            currency: branch.currency,
            purchasedOn: dto.purchasedOn,
            lines: lines.length,
          },
        },
        tx,
      );
      return this.one(tx, actor, id);
    }, TX);
  }

  // An expense that names the purchase. The purchase row stays locked until the expense is written, so two payments at
  // once cannot pay more than is owed.
  async pay(
    actor: StaffContext,
    id: string,
    dto: PayPurchaseDto,
  ): Promise<PurchaseResponse> {
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: { supplier: { select: { name: true } } },
    });
    if (!purchase || !canAccessBranch(actor, purchase.branchId))
      throw new NotFoundException("Purchase not found");
    const category = await this.prisma.expenseCategory.findFirst({
      where: { accountCode: GOODS_ACCOUNT, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { nameAr: "asc" }],
      select: { id: true },
    });
    if (!category)
      throw new ConflictException(
        "Switch on an expense category for goods for resale first (expense settings)",
      );
    await this.expenses.record(
      actor,
      {
        branchId: purchase.branchId,
        categoryId: category.id,
        amount: dto.amount,
        method: dto.method,
        spentOn: dto.spentOn,
        reference: dto.reference,
        payee: purchase.supplier?.name ?? purchase.purchaseNo,
        note: dto.note || purchase.purchaseNo,
      },
      new Date(),
      async (tx) => {
        const locked = await this.lock(tx, id);
        if (locked.status !== "RECEIVED")
          throw new ConflictException("This purchase was cancelled");
        if (locked.currency !== locked.branch.currency)
          throw new ConflictException(
            "The branch's currency changed since this purchase",
          );
        const { owed } = purchaseMoney(locked.total, locked.payments);
        if (toMoney(dto.amount).greaterThan(owed))
          throw new ConflictException(
            `Only ${owed} is still owed on this purchase`,
          );
        return id;
      },
    );
    return this.one(this.prisma, actor, id);
  }

  async cancel(
    actor: StaffContext,
    id: string,
    dto: CancelPurchaseDto,
    now = new Date(),
  ): Promise<PurchaseResponse> {
    return this.prisma.$transaction(async (tx) => {
      const purchase = await this.lock(tx, id);
      if (!canAccessBranch(actor, purchase.branchId))
        throw new NotFoundException("Purchase not found");
      if (purchase.status !== "RECEIVED")
        throw new ConflictException("This purchase was already cancelled");
      if (purchase.payments.some((p) => LIVE_PAYMENTS.includes(p.status))) {
        throw new ConflictException(
          "Take back its payments first, from the expenses page",
        );
      }
      const lines = await tx.purchaseLine.findMany({
        where: { purchaseId: id },
        include: { product: { select: { name: true } } },
        orderBy: { productId: "asc" },
      });
      for (const line of lines) {
        await this.inventory.goodsOut(tx, {
          branchId: purchase.branchId,
          productId: line.productId,
          name: line.product.name,
          quantity: line.baseQuantity,
          reason: StockMovementReason.PURCHASE_CANCELLED,
          unitCost: baseUnitCost(line),
          note: purchase.purchaseNo,
          actorUserId: actor.userId,
          purchaseId: id,
        });
      }
      await tx.purchase.update({
        where: { id },
        data: {
          status: "CANCELLED",
          cancelledById: actor.userId,
          cancelledAt: now,
          cancelReason: dto.reason,
        },
      });
      await this.audit.record(
        {
          action: "PURCHASE_CANCELLED",
          entity: "purchase",
          entityId: id,
          branchId: purchase.branchId,
          data: {
            purchaseNo: purchase.purchaseNo,
            total: fmt(purchase.total),
            currency: purchase.currency,
            reason: dto.reason,
          },
        },
        tx,
      );
      return this.one(tx, actor, id);
    }, TX);
  }

  // ---------- Parts ----------

  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "purchases" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const purchase = await tx.purchase.findUnique({
      where: { id },
      include: {
        branch: { select: { currency: true } },
        payments: { select: { status: true, amount: true } },
      },
    });
    if (!purchase) throw new NotFoundException("Purchase not found");
    return purchase;
  }

  // Two suppliers with one name would split what is owed to them. Spelling with capitals makes no difference.
  private async assertNewName(
    tx: Tx,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const taken = await tx.supplier.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (taken)
      throw new ConflictException("There is already a supplier with this name");
  }

  private async one(
    db: Tx | PrismaService,
    actor: StaffContext,
    id: string,
  ): Promise<PurchaseResponse> {
    const p = await db.purchase.findUnique({
      where: { id },
      include: {
        ...ROW_INCLUDE,
        payments: { orderBy: [{ requestedAt: "asc" }, { id: "asc" }] },
        lines: {
          include: {
            product: { select: { name: true } },
            unit: { select: { id: true, nameAr: true, nameEn: true } },
          },
          orderBy: { lineNo: "asc" },
        },
      },
    });
    if (!p || !canAccessBranch(actor, p.branchId))
      throw new NotFoundException("Purchase not found");
    const person = await staffNames(db, [p.recordedById, p.cancelledById]);
    const row = rowView(p);
    const live = p.payments.some((payment) =>
      LIVE_PAYMENTS.includes(payment.status),
    );
    return {
      ...row,
      note: p.note,
      lines: p.lines.map((l) => ({
        productId: l.productId,
        productName: l.product.name,
        unit: l.unit,
        factor: formatQuantity(l.factor),
        quantity: formatQuantity(l.quantity),
        baseQuantity: formatQuantity(l.baseQuantity),
        unitCost: fmt(l.unitCost),
        lineTotal: fmt(l.lineTotal),
      })),
      payments: p.payments.map((e) => ({
        id: e.id,
        expenseNo: e.expenseNo,
        amount: fmt(e.amount),
        method: e.method as ExpenseMethod,
        reference: e.reference,
        spentOn: fromDbDate(e.spentOn),
        status: e.status as ExpenseStatus,
      })),
      recordedBy: person(p.recordedById),
      recordedAt: p.recordedAt.toISOString(),
      cancelledBy: p.cancelledById ? person(p.cancelledById) : null,
      cancelledAt: p.cancelledAt?.toISOString() ?? null,
      cancelReason: p.cancelReason,
      actions: {
        pay:
          p.status === "RECEIVED" &&
          Number(row.owed) > 0 &&
          hasPermission(actor, "expense.record", p.branchId) &&
          hasPermission(actor, "expense.read", p.branchId),
        cancel:
          p.status === "RECEIVED" &&
          !live &&
          hasPermission(actor, "purchase.cancel", p.branchId),
      },
    };
  }
}

const supplierView = (s: SupplierResponse): SupplierResponse => ({
  id: s.id,
  name: s.name,
  phone: s.phone,
  note: s.note,
  isActive: s.isActive,
});

function rowView(p: Row): PurchaseRow {
  return {
    id: p.id,
    purchaseNo: p.purchaseNo,
    branchId: p.branchId,
    branchName: p.branch.name,
    supplier: p.supplier,
    supplierInvoiceNo: p.supplierInvoiceNo,
    purchasedOn: fromDbDate(p.purchasedOn),
    currency: p.currency,
    status: p.status as PurchaseStatus,
    lineCount: p._count.lines,
    ...purchaseMoney(p.total, p.payments),
  };
}
