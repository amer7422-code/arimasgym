import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  CatalogStatus,
  Prisma,
  ProductBarcodeStatus,
  StockMovementReason,
} from "@prisma/client";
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
import { pageWindow } from "../common/pagination";
import { PrismaService } from "../prisma/prisma.service";
import type {
  CancelTransferDto,
  ListTransfersDto,
  ReceiveTransferDto,
  SendTransferDto,
  TransferStatus,
} from "./purchasing.dto";
import type {
  TransferBranch,
  TransferPageResponse,
  TransferResponse,
  TransferRow,
} from "./purchasing.response";
import { nextNo, staffNames } from "./purchasing.rules";

// INV-01: goods from one branch to another, in two steps so nothing is on two shelves or on none without a record.
//   * Sending takes the goods off the sender's shelf at once.
//   * Receiving is done at the other branch, by someone who may transfer there. Each branch keeps its own product list,
//     so the receiver picks which of their products each line is; the app suggests the same barcode, code or name.
//   * Until it is received, either side can cancel it and the goods go back to the sender's shelf.
// The cost travels with the goods when both products are priced in one currency. No journal entry: the club still owns
// the same goods.

type Tx = Prisma.TransactionClient;

// Up to a hundred products move in one transaction, so it gets longer than the usual five seconds.
const TX = { timeout: 30_000, maxWait: 10_000 } as const;

const ROW_INCLUDE = {
  fromBranch: { select: { id: true, name: true } },
  toBranch: { select: { id: true, name: true } },
  _count: { select: { lines: true } },
} satisfies Prisma.StockTransferInclude;

@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  // Where this branch can send goods: every other active branch, whatever the reader's own branches are.
  async branches(
    actor: StaffContext,
    branchId: string,
  ): Promise<TransferBranch[]> {
    assertBranch(actor, branchId);
    return this.prisma.branch.findMany({
      where: { isActive: true, id: { not: branchId } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }

  async list(
    actor: StaffContext,
    dto: ListTransfersDto,
  ): Promise<TransferPageResponse> {
    assertBranch(actor, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.StockTransferWhereInput = {
      OR: [{ fromBranchId: dto.branchId }, { toBranchId: dto.branchId }],
      ...(dto.status ? { status: dto.status } : {}),
    };
    const [total, rows, incoming] = await Promise.all([
      this.prisma.stockTransfer.count({ where }),
      this.prisma.stockTransfer.findMany({
        where,
        include: ROW_INCLUDE,
        orderBy: [{ sentAt: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
      this.prisma.stockTransfer.count({
        where: { toBranchId: dto.branchId, status: "SENT" },
      }),
    ]);
    const person = await staffNames(
      this.prisma,
      rows.flatMap((r) => [r.sentById, r.decidedById]),
    );
    return {
      items: rows.map((r) => rowView(r, person)),
      total,
      page,
      pageSize,
      incoming,
    };
  }

  async get(actor: StaffContext, id: string): Promise<TransferResponse> {
    return this.one(this.prisma, actor, id);
  }

  async send(
    actor: StaffContext,
    dto: SendTransferDto,
    now = new Date(),
  ): Promise<TransferResponse> {
    assertBranch(actor, dto.fromBranchId);
    if (dto.fromBranchId === dto.toBranchId)
      throw new BadRequestException("Choose another branch to send to");
    const ids = dto.lines.map((line) => line.productId);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException("Write each product once");
    return this.prisma.$transaction(async (tx) => {
      const [from, to] = await Promise.all(
        [dto.fromBranchId, dto.toBranchId].map((id) =>
          tx.branch.findUnique({
            where: { id },
            select: { id: true, code: true, isActive: true },
          }),
        ),
      );
      if (!from?.isActive || !to?.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      const products = await tx.product.findMany({
        where: {
          id: { in: ids },
          branchId: from.id,
          status: CatalogStatus.ACTIVE,
        },
        select: { id: true, name: true },
      });
      const names = new Map(products.map((p) => [p.id, p.name]));
      if (names.size !== ids.length)
        throw new BadRequestException(
          "Every product must be active and in this branch",
        );
      const lines = dto.lines.map((line, index) => ({
        lineNo: index + 1,
        productId: line.productId,
        quantity: new Prisma.Decimal(line.quantity),
      }));
      if (lines.some((line) => line.quantity.lte(0)))
        throw new BadRequestException(
          "Every quantity must be greater than zero",
        );

      const id = randomUUID();
      const transferNo = await nextNo(tx, from, "stock_transfer", "TRF");
      await tx.stockTransfer.create({
        data: {
          id,
          transferNo,
          fromBranchId: from.id,
          toBranchId: to.id,
          note: dto.note || null,
          sentById: actor.userId,
          sentAt: now,
        },
      });
      for (const line of [...lines].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      )) {
        const unitCost = await this.inventory.goodsOut(tx, {
          branchId: from.id,
          productId: line.productId,
          name: names.get(line.productId) ?? "",
          quantity: line.quantity,
          reason: StockMovementReason.TRANSFER_OUT,
          unitCost: null,
          note: transferNo,
          actorUserId: actor.userId,
          transferId: id,
        });
        await tx.stockTransferLine.create({
          data: { transferId: id, ...line, unitCost },
        });
      }
      await this.audit.record(
        {
          action: "STOCK_TRANSFER_SENT",
          entity: "stock_transfer",
          entityId: id,
          branchId: from.id,
          data: { transferNo, toBranchId: to.id, lines: lines.length },
        },
        tx,
      );
      return this.one(tx, actor, id);
    }, TX);
  }

  async receive(
    actor: StaffContext,
    id: string,
    dto: ReceiveTransferDto,
    now = new Date(),
  ): Promise<TransferResponse> {
    return this.prisma.$transaction(async (tx) => {
      const transfer = await this.lockSent(tx, id);
      if (!canAccessBranch(actor, transfer.toBranchId))
        throw new NotFoundException("Transfer not found");
      const chosen = new Map(dto.lines.map((line) => [line.lineNo, line]));
      if (
        chosen.size !== dto.lines.length ||
        transfer.lines.length !== chosen.size ||
        transfer.lines.some((line) => !chosen.has(line.lineNo))
      ) {
        throw new BadRequestException(
          "Choose a product for every line of the transfer",
        );
      }
      const targets = dto.lines.map((line) => line.toProductId);
      if (new Set(targets).size !== targets.length)
        throw new BadRequestException(
          "Choose a different product for each line",
        );
      const products = await tx.product.findMany({
        where: {
          id: { in: targets },
          branchId: transfer.toBranchId,
          status: CatalogStatus.ACTIVE,
        },
        select: { id: true, name: true, baseUnitId: true, currency: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      const arrivals = transfer.lines.map((line) => {
        const choice = chosen.get(line.lineNo);
        const product = choice && byId.get(choice.toProductId);
        if (!product)
          throw new BadRequestException(
            "Every chosen product must be active and in this branch",
          );
        if (product.baseUnitId !== line.product.baseUnitId)
          throw new ConflictException(
            `${product.name} is counted in another unit than ${line.product.name}`,
          );
        return { line, product, openingQuantity: choice?.openingQuantity };
      });
      for (const { line, product, openingQuantity } of arrivals.sort((a, b) =>
        a.product.id.localeCompare(b.product.id),
      )) {
        await this.inventory.goodsIn(tx, {
          branchId: transfer.toBranchId,
          productId: product.id,
          name: product.name,
          quantity: line.quantity,
          reason: StockMovementReason.TRANSFER_IN,
          unitCost:
            product.currency === line.product.currency ? line.unitCost : null,
          openingQuantity,
          note: transfer.transferNo,
          actorUserId: actor.userId,
          transferId: id,
        });
        await tx.stockTransferLine.update({
          where: { id: line.id },
          data: { toProductId: product.id },
        });
      }
      await tx.stockTransfer.update({
        where: { id },
        data: { status: "RECEIVED", decidedById: actor.userId, decidedAt: now },
      });
      await this.audit.record(
        {
          action: "STOCK_TRANSFER_RECEIVED",
          entity: "stock_transfer",
          entityId: id,
          branchId: transfer.toBranchId,
          data: {
            transferNo: transfer.transferNo,
            fromBranchId: transfer.fromBranchId,
            lines: arrivals.length,
          },
        },
        tx,
      );
      return this.one(tx, actor, id);
    }, TX);
  }

  // The sender takes it back, or the receiver refuses it. Either way the goods return to the sender's shelf.
  async cancel(
    actor: StaffContext,
    id: string,
    dto: CancelTransferDto,
    now = new Date(),
  ): Promise<TransferResponse> {
    return this.prisma.$transaction(async (tx) => {
      const transfer = await this.lockSent(tx, id);
      if (
        !canAccessBranch(actor, transfer.fromBranchId) &&
        !canAccessBranch(actor, transfer.toBranchId)
      )
        throw new NotFoundException("Transfer not found");
      for (const line of [...transfer.lines].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      )) {
        await this.inventory.goodsIn(tx, {
          branchId: transfer.fromBranchId,
          productId: line.productId,
          name: line.product.name,
          quantity: line.quantity,
          reason: StockMovementReason.TRANSFER_IN,
          unitCost: line.unitCost,
          note: transfer.transferNo,
          actorUserId: actor.userId,
          transferId: id,
        });
      }
      await tx.stockTransfer.update({
        where: { id },
        data: {
          status: "CANCELLED",
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: dto.reason,
        },
      });
      await this.audit.record(
        {
          action: "STOCK_TRANSFER_CANCELLED",
          entity: "stock_transfer",
          entityId: id,
          branchId: transfer.fromBranchId,
          data: {
            transferNo: transfer.transferNo,
            toBranchId: transfer.toBranchId,
            reason: dto.reason,
          },
        },
        tx,
      );
      return this.one(tx, actor, id);
    }, TX);
  }

  // ---------- Parts ----------

  private async lockSent(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "stock_transfers" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const transfer = await tx.stockTransfer.findUnique({
      where: { id },
      include: {
        lines: {
          include: {
            product: {
              select: { name: true, baseUnitId: true, currency: true },
            },
          },
          orderBy: { lineNo: "asc" },
        },
      },
    });
    if (!transfer) throw new NotFoundException("Transfer not found");
    if (transfer.status !== "SENT")
      throw new ConflictException(
        "This transfer was already received or cancelled",
      );
    return transfer;
  }

  private async one(
    db: Tx | PrismaService,
    actor: StaffContext,
    id: string,
  ): Promise<TransferResponse> {
    const t = await db.stockTransfer.findUnique({
      where: { id },
      include: {
        ...ROW_INCLUDE,
        lines: {
          include: {
            product: {
              select: {
                name: true,
                code: true,
                baseUnitId: true,
                baseUnit: { select: { id: true, nameAr: true, nameEn: true } },
                barcodes: {
                  where: { status: ProductBarcodeStatus.ACTIVE },
                  select: { value: true },
                },
              },
            },
            toProduct: { select: { name: true } },
          },
          orderBy: { lineNo: "asc" },
        },
      },
    });
    if (
      !t ||
      (!canAccessBranch(actor, t.fromBranchId) &&
        !canAccessBranch(actor, t.toBranchId))
    )
      throw new NotFoundException("Transfer not found");
    const open = t.status === "SENT";
    const receives =
      open &&
      canAccessBranch(actor, t.toBranchId) &&
      hasPermission(actor, "stock.transfer", t.toBranchId);
    const person = await staffNames(db, [t.sentById, t.decidedById]);
    const suggested = receives
      ? await this.suggest(
          db,
          t.toBranchId,
          t.lines.map((l) => l.product),
        )
      : [];
    return {
      ...rowView(t, person),
      note: t.note,
      decisionNote: t.decisionNote,
      lines: t.lines.map((l, index) => ({
        lineNo: l.lineNo,
        productId: l.productId,
        productName: l.product.name,
        unit: l.product.baseUnit,
        quantity: formatQuantity(l.quantity),
        toProductId: l.toProductId,
        toProductName: l.toProduct?.name ?? null,
        suggestedProductId: suggested[index] ?? null,
      })),
      actions: {
        receive: receives,
        cancel:
          receives ||
          (open &&
            canAccessBranch(actor, t.fromBranchId) &&
            hasPermission(actor, "stock.transfer", t.fromBranchId)),
      },
    };
  }

  // The receiving branch's product for each line: the same barcode first, then the same code, then the same name, and
  // always counted in the same unit. No product is suggested twice.
  private async suggest(
    db: Tx | PrismaService,
    branchId: string,
    wanted: {
      name: string;
      code: string | null;
      baseUnitId: string;
      barcodes: { value: string }[];
    }[],
  ): Promise<(string | null)[]> {
    const barcodes = wanted.flatMap((w) => w.barcodes.map((b) => b.value));
    const codes = wanted
      .map((w) => w.code)
      .filter((code): code is string => Boolean(code));
    const candidates = await db.product.findMany({
      where: {
        branchId,
        status: CatalogStatus.ACTIVE,
        OR: [
          { name: { in: wanted.map((w) => w.name) } },
          { code: { in: codes } },
          {
            barcodes: {
              some: {
                status: ProductBarcodeStatus.ACTIVE,
                value: { in: barcodes },
              },
            },
          },
        ],
      },
      select: {
        id: true,
        name: true,
        code: true,
        baseUnitId: true,
        barcodes: {
          where: { status: ProductBarcodeStatus.ACTIVE },
          select: { value: true },
        },
      },
      orderBy: { id: "asc" },
    });
    const used = new Set<string>();
    return wanted.map((w) => {
      const free = candidates.filter(
        (c) => c.baseUnitId === w.baseUnitId && !used.has(c.id),
      );
      const match =
        free.find((c) =>
          c.barcodes.some((b) =>
            w.barcodes.some((own) => own.value === b.value),
          ),
        ) ??
        free.find((c) => w.code !== null && c.code === w.code) ??
        free.find((c) => c.name === w.name);
      if (match) used.add(match.id);
      return match?.id ?? null;
    });
  }
}

function rowView(
  t: Prisma.StockTransferGetPayload<{ include: typeof ROW_INCLUDE }>,
  person: Awaited<ReturnType<typeof staffNames>>,
): TransferRow {
  return {
    id: t.id,
    transferNo: t.transferNo,
    fromBranch: t.fromBranch,
    toBranch: t.toBranch,
    status: t.status as TransferStatus,
    lineCount: t._count.lines,
    sentBy: person(t.sentById),
    sentAt: t.sentAt.toISOString(),
    decidedBy: t.decidedById ? person(t.decidedById) : null,
    decidedAt: t.decidedAt?.toISOString() ?? null,
  };
}
