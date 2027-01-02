import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import {
  countedAt,
  dbDay,
  loadAccountingSettings,
  loadBranch,
  lockOpenDrawer,
  nextDocumentNo,
  peopleNames,
  takenBackAt,
  type BranchFacts,
  type Db,
  type Tx,
} from "../accounting/accounting.common";
import { addMonths, firstDay, monthOf } from "../accounting/accounting.rules";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  branchFilter,
  canAccessBranch,
  hasPermission,
  holdsAtOrganizationLevel,
  scopedBranchIds,
  type StaffContext,
} from "../auth/staff-scope";
import { addDays, fromDbDate, toDbDate, todayIn } from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { pageWindow } from "../common/pagination";
import type { Permission } from "../common/permissions";
import {
  ACCOUNTS,
  LedgerService,
  METHOD_ACCOUNT,
  type LedgerLine,
} from "../finance/ledger.service";
import { PrismaService } from "../prisma/prisma.service";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import {
  ASSET_ACCOUNTS,
  ASSET_INCLUDE,
  assetFigures,
  lastPostedMonths,
  lockBranchAssets,
  postedDepreciation,
  type AssetRow,
} from "./assets.common";
import type {
  AddAssetDto,
  AddMaintenanceDto,
  AssetExpensesDto,
  AssetSource,
  AssetState,
  DisposalKind,
  DisposeAssetDto,
  ListAssetsDto,
  UpdateAssetDto,
  UpdateMaintenanceDto,
} from "./assets.dto";
import type {
  AssetDetailResponse,
  AssetExpenseResponse,
  AssetOptionsResponse,
  AssetPageResponse,
  AssetResponse,
} from "./assets.response";
import {
  disposalGain,
  firstDepreciationMonth,
  monthlyDepreciation,
} from "./assets.rules";
import {
  assetCategoryView,
  CATEGORY_ORDER,
  loadFinanceSettings,
} from "./finance-settings.service";

// FIN-PAGES-01: what the club owns and uses.
//   * Money is spent on the expenses page only. An asset takes its cost out of an approved expense: the expense's account goes
//     down and equipment goes up, so the month no longer carries the whole price.
//   * Something the club owned before its books comes in against the opening balances, with what it had already lost.
//   * Something a journal already put into the books is only described here and posts nothing.
//   * Sold or written off, it leaves with what it lost until then, and the difference is a profit or a loss. Cash goes into the
//     open drawer, and closing the drawer expects that much more (FinanceService.closeSession).
//   * Nothing is deleted. A mistake is taken back by the opposite entry.

// A list to choose from, not a page to read.
const EXPENSES_SHOWN = 50;

@Injectable()
export class AssetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  async options(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<AssetOptionsResponse> {
    assertBranch(actor, branchId);
    const branch = await loadBranch(this.prisma, branchId);
    const may = (permission: Permission) =>
      hasPermission(actor, permission, branchId);
    const [settings, accounting, drawer, categories, suppliers] =
      await Promise.all([
        loadFinanceSettings(this.prisma, branchId),
        loadAccountingSettings(this.prisma, branchId),
        this.prisma.cashSession.count({
          where: { branchId, openMarker: "OPEN" },
        }),
        this.prisma.assetCategory.findMany({
          where: { isActive: true },
          orderBy: CATEGORY_ORDER,
        }),
        this.prisma.supplier.findMany({
          where: { isActive: true },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
      ]);
    return {
      branchId,
      currency: branch.currency,
      today: todayIn(branch.timezone, now),
      drawerOpen: drawer > 0,
      assetMinCost: fmt(settings.assetMinCost),
      referenceRequired: accounting.incomeReferenceRequired,
      categories: categories.map(assetCategoryView),
      suppliers,
      can: {
        add: may("asset.manage"),
        fromExpense: may("asset.manage") && may("expense.read"),
        dispose: may("asset.dispose"),
        depreciate: may("asset.depreciate"),
        manageSettings: holdsAtOrganizationLevel(
          actor,
          "finance.settings.manage",
        ),
      },
    };
  }

  // Approved expenses an asset can be made of, or a repair was paid with. A payment to a supplier for goods is stock, not an
  // asset.
  async expenses(
    actor: StaffContext,
    dto: AssetExpensesDto,
  ): Promise<AssetExpenseResponse[]> {
    assertBranch(actor, dto.branchId);
    const repair = dto.use === "MAINTENANCE";
    const minimum = repair
      ? ZERO
      : (await loadFinanceSettings(this.prisma, dto.branchId)).assetMinCost;
    const text: Prisma.StringFilter<"Expense"> | null = dto.q
      ? { contains: dto.q, mode: "insensitive" }
      : null;
    const rows = await this.prisma.expense.findMany({
      where: {
        branchId: dto.branchId,
        status: "APPROVED",
        ...(repair ? {} : { purchaseId: null, amount: { gte: minimum } }),
        ...(text
          ? {
              OR: [
                { expenseNo: text },
                { payee: text },
                { reference: text },
                { note: text },
              ],
            }
          : {}),
      },
      include: {
        category: { select: { nameAr: true } },
        assets: {
          where: { status: { not: "REMOVED" } },
          select: { cost: true },
        },
      },
      orderBy: [{ spentOn: "desc" }, { requestedAt: "desc" }, { id: "asc" }],
      take: EXPENSES_SHOWN,
    });
    return rows
      .map((row) => ({ row, left: row.amount.minus(sumCost(row.assets)) }))
      .filter(
        ({ left }) =>
          repair ||
          (left.greaterThan(ZERO) && left.greaterThanOrEqualTo(minimum)),
      )
      .map(({ row, left }) => ({
        id: row.id,
        expenseNo: row.expenseNo,
        spentOn: fromDbDate(row.spentOn),
        category: row.category.nameAr,
        payee: row.payee,
        note: row.note,
        currency: row.currency,
        amount: fmt(row.amount),
        left: fmt(left),
      }));
  }

  async list(
    actor: StaffContext,
    dto: ListAssetsDto,
    now = new Date(),
  ): Promise<AssetPageResponse> {
    if (dto.branchId) assertBranch(actor, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const text: Prisma.StringFilter<"FixedAsset"> | null = dto.q
      ? { contains: dto.q, mode: "insensitive" }
      : null;
    const where: Prisma.FixedAssetWhereInput = {
      ...(dto.branchId
        ? { branchId: dto.branchId }
        : (branchFilter(actor) as Prisma.FixedAssetWhereInput)),
      ...stateFilter(dto.state),
      ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
      ...(text
        ? {
            OR: [
              { assetNo: text },
              { name: text },
              { serialNo: text },
              { location: text },
            ],
          }
        : {}),
    };
    const [total, rows, totals] = await Promise.all([
      this.prisma.fixedAsset.count({ where }),
      this.prisma.fixedAsset.findMany({
        where,
        include: ASSET_INCLUDE,
        orderBy: [{ acquiredOn: "desc" }, { assetNo: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
      this.totals(actor, dto.branchId),
    ]);
    return {
      items: await this.views(this.prisma, actor, rows, now),
      total,
      page,
      pageSize,
      totals: totals.map((row) => ({
        currency: row.currency,
        count: row.count,
        cost: fmt(row.cost),
        accumulated: fmt(row.accumulated),
        bookValue: fmt(row.cost.minus(row.accumulated)),
      })),
      withoutLife: totals.reduce((sum, row) => sum + row.withoutLife, 0),
    };
  }

  async get(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<AssetDetailResponse> {
    const row = await this.prisma.fixedAsset.findUnique({
      where: { id },
      include: {
        ...ASSET_INCLUDE,
        maintenance: {
          ...ASSET_INCLUDE.maintenance,
          include: {
            expense: { select: { id: true, expenseNo: true, amount: true } },
          },
        },
        depreciation: {
          where: { run: { is: { status: "POSTED" } } },
          select: { amount: true, run: { select: { month: true } } },
          orderBy: { run: { month: "desc" } },
        },
      },
    });
    if (
      !row ||
      !canAccessBranch(actor, row.branchId) ||
      !hasPermission(actor, "asset.read", row.branchId)
    )
      throw new NotFoundException("Asset not found");
    const [view] = await this.views(this.prisma, actor, [row], now);
    const person = await peopleNames(
      this.prisma,
      row.maintenance.map((one) => one.createdById),
    );
    const seesExpenses = hasPermission(actor, "expense.read", row.branchId);
    return {
      ...view,
      maintenance: row.maintenance.map((one) => ({
        id: one.id,
        startsOn: fromDbDate(one.startsOn),
        endedOn: one.endedOn ? fromDbDate(one.endedOn) : null,
        nextOn: one.nextOn ? fromDbDate(one.nextOn) : null,
        note: one.note,
        expense: one.expense
          ? {
              id: one.expense.id,
              expenseNo: one.expense.expenseNo,
              amount: seesExpenses ? fmt(one.expense.amount) : null,
            }
          : null,
        createdBy: person(one.createdById),
      })),
      depreciation: row.depreciation.map((line) => ({
        month: monthOf(fromDbDate(line.run.month)),
        amount: fmt(line.amount),
      })),
    };
  }

  // ---------- Adding, changing, removing ----------

  async add(
    actor: StaffContext,
    dto: AddAssetDto,
    now = new Date(),
  ): Promise<AssetResponse> {
    assertBranch(actor, dto.branchId);
    const cost = toMoney(dto.cost);
    const residual = toMoney(dto.residual ?? "0");
    const opening = toMoney(dto.openingDepreciation ?? "0");
    if (cost.isZero())
      throw new BadRequestException("cost must be greater than zero");
    if (residual.plus(opening).greaterThan(cost))
      throw new BadRequestException(
        "What it will still be worth and what it has lost cannot be more than its cost",
      );
    if (dto.source === "EXPENSE" && !opening.isZero())
      throw new BadRequestException(
        "Something bought with an expense here has lost nothing before it",
      );
    if ((dto.source === "EXPENSE") !== Boolean(dto.expenseId))
      throw new BadRequestException(
        "expenseId goes with source EXPENSE and with nothing else",
      );
    return this.prisma.$transaction(async (tx) => {
      const branch = await loadBranch(tx, dto.branchId);
      if (!branch.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      await lockBranchAssets(tx, branch.id);
      const today = todayIn(branch.timezone, now);
      const acquiredOn = dbDay(dto.acquiredOn);
      const inUseFrom = dto.inUseFrom ?? dto.acquiredOn;
      const inUse = dbDay(inUseFrom);
      if (dto.acquiredOn > today)
        throw new BadRequestException(
          "An asset cannot be bought in the future",
        );
      if (inUseFrom < dto.acquiredOn)
        throw new BadRequestException(
          "It cannot be in use before the day it was bought",
        );
      await this.assertLayout(tx, dto);
      const category = await tx.assetCategory.findUnique({
        where: { id: dto.categoryId },
      });
      if (!category?.isActive)
        throw new BadRequestException("Unknown or switched-off asset category");
      await this.assertSupplier(tx, dto.supplierId);

      const id = randomUUID();
      const assetNo = await nextDocumentNo(tx, branch, "asset", "AST");
      const entryId = await this.postCost(tx, actor, branch, {
        id,
        assetNo,
        source: dto.source,
        expenseId: dto.expenseId ?? null,
        cost,
        opening,
        now,
      });
      const lastPostedMonth =
        (await lastPostedMonths(tx, [branch.id])).get(branch.id) ?? null;
      await tx.fixedAsset.create({
        data: {
          id,
          branchId: branch.id,
          assetNo,
          name: dto.name,
          categoryId: category.id,
          quantity: dto.quantity ?? 1,
          serialNo: dto.serialNo || null,
          location: dto.location || null,
          supplierId: dto.supplierId ?? null,
          source: dto.source,
          expenseId: dto.expenseId ?? null,
          currency: branch.currency,
          cost,
          residual,
          openingDepreciation: opening,
          acquiredOn,
          inUseFrom: inUse,
          depreciatesFrom: toDbDate(
            firstDay(
              firstDepreciationMonth({ inUseFrom, today, lastPostedMonth }),
            ),
          ),
          lifeMonths: dto.lifeMonths ?? category.lifeMonths,
          note: dto.note || null,
          entryId,
          createdById: actor.userId,
          createdAt: now,
        },
      });
      await this.record(tx, "ASSET_ADDED", id, branch.id, {
        assetNo,
        name: dto.name,
        source: dto.source,
        expenseId: dto.expenseId ?? null,
        cost: fmt(cost),
        residual: fmt(residual),
        openingDepreciation: fmt(opening),
        currency: branch.currency,
        lifeMonths: dto.lifeMonths ?? category.lifeMonths,
        journalEntryId: entryId,
      });
      return this.one(tx, actor, id, now);
    });
  }

  async update(
    actor: StaffContext,
    id: string,
    dto: UpdateAssetDto,
    now = new Date(),
  ): Promise<AssetResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "asset.manage");
      this.assertActive(row);
      await this.assertLayout(tx, {
        serialNo: dto.serialNo !== undefined ? dto.serialNo : row.serialNo,
        location: dto.location !== undefined ? dto.location : row.location,
        supplierId:
          dto.supplierId !== undefined ? dto.supplierId : row.supplierId,
        note: dto.note !== undefined ? dto.note : row.note,
      });
      if (dto.categoryId && dto.categoryId !== row.categoryId) {
        const category = await tx.assetCategory.findUnique({
          where: { id: dto.categoryId },
        });
        if (!category?.isActive)
          throw new BadRequestException(
            "Unknown or switched-off asset category",
          );
      }
      if (dto.supplierId && dto.supplierId !== row.supplierId)
        await this.assertSupplier(tx, dto.supplierId);
      if (dto.residual !== undefined) {
        const { accumulated } = await this.figuresOf(tx, row);
        if (toMoney(dto.residual).greaterThan(row.cost.minus(accumulated)))
          throw new BadRequestException(
            "It cannot keep more than it is still worth in the books",
          );
      }
      const data: Prisma.FixedAssetUncheckedUpdateInput = {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
        ...(dto.serialNo !== undefined
          ? { serialNo: dto.serialNo || null }
          : {}),
        ...(dto.location !== undefined
          ? { location: dto.location || null }
          : {}),
        ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
        ...(dto.residual !== undefined
          ? { residual: toMoney(dto.residual) }
          : {}),
        ...(dto.lifeMonths !== undefined ? { lifeMonths: dto.lifeMonths } : {}),
        ...(dto.note !== undefined ? { note: dto.note || null } : {}),
      };
      await tx.fixedAsset.update({ where: { id }, data });
      await this.record(tx, "ASSET_UPDATED", id, row.branchId, {
        assetNo: row.assetNo,
        before: {
          name: row.name,
          categoryId: row.categoryId,
          residual: fmt(row.residual),
          lifeMonths: row.lifeMonths,
        },
        changes: { ...dto },
      });
      return this.one(tx, actor, id, now);
    });
  }

  // For a mistake in writing it down. Once a month of it is posted it is sold or written off instead.
  async remove(
    actor: StaffContext,
    id: string,
    reason: string,
    now = new Date(),
  ): Promise<AssetResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "asset.manage");
      this.assertActive(row);
      if ((await postedDepreciation(tx, [id])).size > 0)
        throw new ConflictException(
          "A month of this asset is posted; sell it or write it off instead",
        );
      const branch = await loadBranch(tx, row.branchId);
      const removalEntryId = row.entryId
        ? await this.ledger.reverse(
            tx,
            row.entryId,
            "ASSET_REMOVED",
            actor.userId,
            `asset ${row.assetNo} removed`,
            await takenBackAt(tx, branch, row.entryId, now),
          )
        : null;
      await tx.fixedAsset.update({
        where: { id },
        data: {
          status: "REMOVED",
          removedById: actor.userId,
          removedAt: now,
          removalReason: reason,
          removalEntryId,
        },
      });
      await this.record(tx, "ASSET_REMOVED", id, row.branchId, {
        assetNo: row.assetNo,
        cost: fmt(row.cost),
        currency: row.currency,
        reason,
        journalEntryId: removalEntryId,
      });
      return this.one(tx, actor, id, now);
    });
  }

  // ---------- Maintenance ----------

  async addMaintenance(
    actor: StaffContext,
    id: string,
    dto: AddMaintenanceDto,
    now = new Date(),
  ): Promise<AssetDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "asset.manage");
      this.assertActive(row);
      if (!dto.endedOn && row.maintenance.some((one) => !one.endedOn))
        throw new ConflictException("This asset is already under maintenance");
      this.assertMaintenanceDays(
        row,
        dto.startsOn,
        dto.endedOn,
        dto.nextOn,
        now,
      );
      await this.assertRepairExpense(tx, row.branchId, dto.expenseId);
      const created = await tx.assetMaintenance.create({
        data: {
          assetId: id,
          startsOn: dbDay(dto.startsOn),
          endedOn: dto.endedOn ? dbDay(dto.endedOn) : null,
          nextOn: dto.nextOn ? dbDay(dto.nextOn) : null,
          note: dto.note,
          expenseId: dto.expenseId ?? null,
          createdById: actor.userId,
          createdAt: now,
        },
      });
      await this.record(tx, "ASSET_MAINTENANCE_ADDED", id, row.branchId, {
        assetNo: row.assetNo,
        maintenanceId: created.id,
        startsOn: dto.startsOn,
        endedOn: dto.endedOn ?? null,
        nextOn: dto.nextOn ?? null,
        expenseId: dto.expenseId ?? null,
      });
    });
    return this.get(actor, id, now);
  }

  async updateMaintenance(
    actor: StaffContext,
    id: string,
    maintenanceId: string,
    dto: UpdateMaintenanceDto,
    now = new Date(),
  ): Promise<AssetDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "asset.manage");
      const one = row.maintenance.find((item) => item.id === maintenanceId);
      if (!one) throw new NotFoundException("Maintenance not found");
      const nextOn =
        dto.nextOn !== undefined
          ? dto.nextOn
          : one.nextOn
            ? fromDbDate(one.nextOn)
            : null;
      const endedOn =
        dto.endedOn ?? (one.endedOn ? fromDbDate(one.endedOn) : undefined);
      this.assertMaintenanceDays(
        row,
        fromDbDate(one.startsOn),
        endedOn,
        nextOn ?? undefined,
        now,
      );
      if (dto.expenseId)
        await this.assertRepairExpense(tx, row.branchId, dto.expenseId);
      await tx.assetMaintenance.update({
        where: { id: maintenanceId },
        data: {
          ...(dto.endedOn !== undefined ? { endedOn: dbDay(dto.endedOn) } : {}),
          ...(dto.nextOn !== undefined
            ? { nextOn: dto.nextOn ? dbDay(dto.nextOn) : null }
            : {}),
          ...(dto.expenseId !== undefined ? { expenseId: dto.expenseId } : {}),
        },
      });
      await this.record(tx, "ASSET_MAINTENANCE_UPDATED", id, row.branchId, {
        assetNo: row.assetNo,
        maintenanceId,
        changes: { ...dto },
      });
    });
    return this.get(actor, id, now);
  }

  // ---------- Selling and writing off ----------

  async dispose(
    actor: StaffContext,
    id: string,
    dto: DisposeAssetDto,
    now = new Date(),
  ): Promise<AssetResponse> {
    const sold = dto.kind === "SOLD";
    const amount = toMoney(dto.amount ?? "0");
    if (sold && (amount.isZero() || !dto.method))
      throw new BadRequestException(
        "A sale says for how much and how it was paid",
      );
    if (!sold && (!amount.isZero() || dto.method))
      throw new BadRequestException(
        "Something written off brings no money; record it as sold",
      );
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "asset.dispose");
      this.assertActive(row);
      if (row.maintenance.some((one) => !one.endedOn))
        throw new ConflictException(
          "End its maintenance first, then sell it or write it off",
        );
      const branch = await loadBranch(tx, row.branchId);
      const settings = await loadAccountingSettings(tx, branch.id);
      const today = todayIn(branch.timezone, now);
      const disposedOn = dbDay(dto.disposedOn);
      if (dto.disposedOn > today)
        throw new BadRequestException("It cannot leave in the future");
      if (
        dto.disposedOn < fromDbDate(row.acquiredOn) ||
        dto.disposedOn < addDays(today, -settings.backdateDays)
      )
        throw new BadRequestException(
          `It can leave at most ${settings.backdateDays} days ago (accounting settings), and not before it was bought`,
        );
      if (
        dto.method &&
        dto.method !== "CASH" &&
        settings.incomeReferenceRequired &&
        !dto.reference
      )
        throw new BadRequestException(
          "A card, bank transfer or wallet payment needs its reference number (accounting settings)",
        );
      const { accumulated } = await this.figuresOf(tx, row);
      const gain = disposalGain({ cost: row.cost, accumulated, amount });
      const cashSessionId =
        dto.method === "CASH" ? await lockOpenDrawer(tx, branch.id) : null;
      const disposalId = randomUUID();
      const lines: LedgerLine[] = [
        ...(accumulated.isZero()
          ? []
          : [{ account: ASSET_ACCOUNTS.ACCUMULATED, debit: accumulated }]),
        ...(dto.method
          ? [{ account: METHOD_ACCOUNT[dto.method], debit: amount }]
          : []),
        ...(gain.isNegative()
          ? [{ account: ASSET_ACCOUNTS.LOSS, debit: gain.abs() }]
          : []),
        { account: ASSET_ACCOUNTS.COST, credit: row.cost },
        ...(gain.greaterThan(ZERO)
          ? [{ account: ASSET_ACCOUNTS.PROFIT, credit: gain }]
          : []),
      ];
      const entryId = await this.ledger.post(tx, {
        branchId: branch.id,
        currency: row.currency,
        sourceType: "ASSET_DISPOSAL",
        sourceId: id,
        memo: `asset ${row.assetNo} ${sold ? "sold" : "written off"}`,
        createdById: actor.userId,
        lines,
      });
      await tx.assetDisposal.create({
        data: {
          id: disposalId,
          assetId: id,
          kind: dto.kind,
          disposedOn,
          amount,
          method: dto.method ?? null,
          payer: dto.payer || null,
          reference: dto.reference || null,
          reason: dto.reason,
          accumulated,
          gain,
          cashSessionId,
          entryId,
          recordedById: actor.userId,
          recordedAt: now,
        },
      });
      await tx.fixedAsset.update({
        where: { id },
        data: { status: "DISPOSED" },
      });
      await this.record(tx, "ASSET_DISPOSED", id, branch.id, {
        assetNo: row.assetNo,
        kind: dto.kind,
        amount: fmt(amount),
        currency: row.currency,
        method: dto.method ?? null,
        gain: fmt(gain),
        reason: dto.reason,
        journalEntryId: entryId,
      });
      return this.one(tx, actor, id, now);
    });
  }

  async undoDisposal(
    actor: StaffContext,
    id: string,
    reason: string,
    now = new Date(),
  ): Promise<AssetResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "asset.dispose");
      const disposal = row.disposals[0];
      if (row.status !== "DISPOSED" || !disposal)
        throw new ConflictException("This asset was not sold or written off");
      const reversalCashSessionId =
        disposal.method === "CASH"
          ? await lockOpenDrawer(tx, row.branchId)
          : null;
      const reversalEntryId = await this.ledger.reverse(
        tx,
        disposal.entryId,
        "ASSET_DISPOSAL_REVERSAL",
        actor.userId,
        `asset ${row.assetNo} back`,
      );
      await tx.assetDisposal.update({
        where: { id: disposal.id },
        data: {
          status: "REVERSED",
          reversedById: actor.userId,
          reversedAt: now,
          reversalReason: reason,
          reversalCashSessionId,
          reversalEntryId,
        },
      });
      await tx.fixedAsset.update({ where: { id }, data: { status: "ACTIVE" } });
      await this.record(tx, "ASSET_DISPOSAL_REVERSED", id, row.branchId, {
        assetNo: row.assetNo,
        amount: fmt(disposal.amount),
        currency: row.currency,
        reason,
        journalEntryId: reversalEntryId,
      });
      return this.one(tx, actor, id, now);
    });
  }

  // ---------- Parts ----------

  // The cost goes into equipment: out of the expense's account, or out of the opening balances.
  private async postCost(
    tx: Tx,
    actor: StaffContext,
    branch: BranchFacts,
    asset: {
      id: string;
      assetNo: string;
      source: AssetSource;
      expenseId: string | null;
      cost: Prisma.Decimal;
      opening: Prisma.Decimal;
      now: Date;
    },
  ): Promise<string | null> {
    if (asset.source === "IN_BOOKS") return null;
    const entry = {
      branchId: branch.id,
      currency: branch.currency,
      sourceType: "ASSET_ADDED",
      sourceId: asset.id,
      memo: `asset ${asset.assetNo}`,
      createdById: actor.userId,
    };
    if (asset.source === "OWNED") {
      const rest = asset.cost.minus(asset.opening);
      return this.ledger.post(tx, {
        ...entry,
        lines: [
          { account: ASSET_ACCOUNTS.COST, debit: asset.cost },
          ...(asset.opening.isZero()
            ? []
            : [{ account: ASSET_ACCOUNTS.ACCUMULATED, credit: asset.opening }]),
          ...(rest.isZero()
            ? []
            : [{ account: ACCOUNTS.OPENING_EQUITY, credit: rest }]),
        ],
      });
    }
    if (!hasPermission(actor, "expense.read", branch.id))
      throw new NotFoundException("Expense not found");
    // Reversing an expense takes the same row, so its cost is never both given back and owned.
    await tx.$queryRaw`SELECT 1 FROM "expenses" WHERE "id" = ${asset.expenseId}::uuid FOR UPDATE`;
    const expense = await tx.expense.findUnique({
      where: { id: asset.expenseId ?? "" },
      include: {
        entry: {
          select: {
            postedAt: true,
            lines: { select: { accountCode: true, debit: true } },
          },
        },
        assets: {
          where: { status: { not: "REMOVED" } },
          select: { cost: true },
        },
      },
    });
    if (!expense || expense.branchId !== branch.id)
      throw new NotFoundException("Expense not found");
    if (expense.status !== "APPROVED" || !expense.entry)
      throw new ConflictException(
        "Only an approved expense can become an asset",
      );
    if (expense.purchaseId)
      throw new ConflictException(
        "This expense paid a supplier for goods, which are stock and not an asset",
      );
    const settings = await loadFinanceSettings(tx, branch.id);
    if (asset.cost.lessThan(settings.assetMinCost))
      throw new BadRequestException(
        `Below ${fmt(settings.assetMinCost)} ${branch.currency} it stays an expense (finance settings)`,
      );
    const left = expense.amount.minus(sumCost(expense.assets));
    if (asset.cost.greaterThan(left))
      throw new BadRequestException(
        `Only ${fmt(left)} ${branch.currency} is left of this expense`,
      );
    // The account the expense was posted to, which the category may have left since.
    const account = expense.entry.lines.find((line) =>
      line.debit.greaterThan(ZERO),
    );
    if (!account) throw new ConflictException("This expense has no entry");
    return this.ledger.post(tx, {
      ...entry,
      postedAt: await countedAt(
        tx,
        branch,
        todayIn(branch.timezone, expense.entry.postedAt),
        asset.now,
      ),
      lines: [
        { account: ASSET_ACCOUNTS.COST, debit: asset.cost },
        { account: account.accountCode, credit: asset.cost },
      ],
    });
  }

  private async lock(
    tx: Tx,
    actor: StaffContext,
    id: string,
    permission: "asset.manage" | "asset.dispose",
  ): Promise<AssetRow> {
    const found = await tx.fixedAsset.findUnique({
      where: { id },
      select: { branchId: true },
    });
    if (
      !found ||
      !canAccessBranch(actor, found.branchId) ||
      !hasPermission(actor, permission, found.branchId)
    )
      throw new NotFoundException("Asset not found");
    await lockBranchAssets(tx, found.branchId);
    return tx.fixedAsset.findUniqueOrThrow({
      where: { id },
      include: ASSET_INCLUDE,
    });
  }

  private assertActive(row: AssetRow): void {
    if (row.status !== "ACTIVE")
      throw new ConflictException(
        row.status === "REMOVED"
          ? "This asset was removed"
          : "This asset was sold or written off",
      );
  }

  private async assertLayout(
    db: Db,
    values: {
      serialNo?: string | null;
      location?: string | null;
      supplierId?: string | null;
      note?: string | null;
    },
  ): Promise<void> {
    const { fields } = await loadScreenLayout(db, "assets");
    if (fields.serialNo === "REQUIRED" && !values.serialNo)
      throw new BadRequestException(
        "Write its serial number (screen settings)",
      );
    if (fields.location === "REQUIRED" && !values.location)
      throw new BadRequestException("Write where it stands (screen settings)");
    if (fields.supplier === "REQUIRED" && !values.supplierId)
      throw new BadRequestException("Choose its supplier (screen settings)");
    if (fields.note === "REQUIRED" && !values.note)
      throw new BadRequestException("Write a note (screen settings)");
  }

  private async assertSupplier(db: Db, id: string | undefined): Promise<void> {
    if (!id) return;
    if ((await db.supplier.count({ where: { id, isActive: true } })) === 0)
      throw new BadRequestException("Unknown or switched-off supplier");
  }

  private assertMaintenanceDays(
    row: AssetRow,
    startsOn: string,
    endedOn: string | undefined,
    nextOn: string | undefined,
    now: Date,
  ): void {
    const today = todayIn(row.branch.timezone, now);
    for (const day of [startsOn, endedOn, nextOn]) if (day) dbDay(day);
    if (startsOn > today || (endedOn && endedOn > today))
      throw new BadRequestException(
        "Maintenance is written once it starts or ends, not before",
      );
    if (startsOn < fromDbDate(row.acquiredOn))
      throw new BadRequestException("It was not the club's on that day");
    if (endedOn && endedOn < startsOn)
      throw new BadRequestException("It cannot end before it starts");
    if (nextOn && nextOn <= (endedOn ?? startsOn))
      throw new BadRequestException(
        "The next maintenance comes after this one",
      );
  }

  private async assertRepairExpense(
    db: Db,
    branchId: string,
    id: string | undefined,
  ): Promise<void> {
    if (!id) return;
    if (
      (await db.expense.count({
        where: { id, branchId, status: "APPROVED" },
      })) === 0
    )
      throw new BadRequestException(
        "Choose an approved expense of the same branch",
      );
  }

  private async figuresOf(db: Db, row: AssetRow) {
    return assetFigures(
      row,
      (await postedDepreciation(db, [row.id])).get(row.id),
    );
  }

  private record(
    tx: Tx,
    action: string,
    id: string,
    branchId: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        entity: "fixed_asset",
        entityId: id,
        branchId,
        data: data as Prisma.InputJsonObject,
      },
      tx,
    );
  }

  private async totals(actor: StaffContext, branchId: string | undefined) {
    const ids = scopedBranchIds(actor, branchId);
    if (ids !== "all" && ids.length === 0) return [];
    const scope =
      ids === "all"
        ? Prisma.sql`TRUE`
        : Prisma.sql`a."branch_id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
    return this.prisma.$queryRaw<
      Array<{
        currency: string;
        count: number;
        cost: Prisma.Decimal;
        accumulated: Prisma.Decimal;
        withoutLife: number;
      }>
    >`
      SELECT a."currency", COUNT(*)::int AS "count", SUM(a."cost") AS "cost",
        SUM(a."opening_depreciation" + COALESCE(d."lost", 0)) AS "accumulated",
        (COUNT(*) FILTER (WHERE a."life_months" IS NULL))::int AS "withoutLife"
      FROM "fixed_assets" a
      LEFT JOIN (
        SELECT l."asset_id", SUM(l."amount") AS "lost"
        FROM "depreciation_lines" l INNER JOIN "depreciation_runs" r ON r."id" = l."run_id"
        WHERE r."status" = 'POSTED' GROUP BY l."asset_id"
      ) d ON d."asset_id" = a."id"
      WHERE a."status" = 'ACTIVE' AND ${scope}
      GROUP BY a."currency" ORDER BY a."currency"`;
  }

  private async one(
    db: Db,
    actor: StaffContext,
    id: string,
    now: Date,
  ): Promise<AssetResponse> {
    const row = await db.fixedAsset.findUniqueOrThrow({
      where: { id },
      include: ASSET_INCLUDE,
    });
    return (await this.views(db, actor, [row], now))[0];
  }

  private async views(
    db: Db,
    actor: StaffContext,
    rows: AssetRow[],
    now: Date,
  ): Promise<AssetResponse[]> {
    const [posted, months, person] = await Promise.all([
      postedDepreciation(
        db,
        rows.map((row) => row.id),
      ),
      lastPostedMonths(
        db,
        rows.map((row) => row.branchId),
      ),
      peopleNames(
        db,
        rows.flatMap((row) => [
          row.createdById,
          row.disposals[0]?.recordedById ?? null,
        ]),
      ),
    ]);
    return rows.map((row): AssetResponse => {
      const figures = assetFigures(row, posted.get(row.id));
      const active = row.status === "ACTIVE";
      const open = row.maintenance.find((one) => !one.endedOn);
      const latest = row.maintenance[0];
      const disposal = row.disposals[0];
      const last = months.get(row.branchId);
      const starts = monthOf(figures.depreciatesFrom);
      const following = last
        ? addMonths(last, 1)
        : monthOf(todayIn(row.branch.timezone, now));
      const manages = hasPermission(actor, "asset.manage", row.branchId);
      const disposes = hasPermission(actor, "asset.dispose", row.branchId);
      return {
        id: row.id,
        assetNo: row.assetNo,
        name: row.name,
        branchId: row.branchId,
        branchName: row.branch.name,
        category: row.category,
        quantity: row.quantity,
        serialNo: row.serialNo,
        location: row.location,
        supplier: row.supplier,
        source: row.source as AssetSource,
        expense: row.expense,
        currency: row.currency,
        cost: fmt(row.cost),
        residual: fmt(row.residual),
        accumulated: fmt(figures.accumulated),
        bookValue: fmt(active ? row.cost.minus(figures.accumulated) : ZERO),
        acquiredOn: fromDbDate(row.acquiredOn),
        inUseFrom: fromDbDate(row.inUseFrom),
        depreciatesFrom: starts,
        lifeMonths: row.lifeMonths,
        monthly: fmt(
          active
            ? monthlyDepreciation(
                figures,
                following > starts ? following : starts,
              )
            : ZERO,
        ),
        note: row.note,
        state: stateOf(row.status, Boolean(open)),
        maintenanceDue:
          active && !open && latest?.nextOn ? fromDbDate(latest.nextOn) : null,
        disposal: disposal
          ? {
              kind: disposal.kind as DisposalKind,
              disposedOn: fromDbDate(disposal.disposedOn),
              amount: fmt(disposal.amount),
              method: disposal.method,
              payer: disposal.payer,
              reference: disposal.reference,
              reason: disposal.reason,
              gain: fmt(disposal.gain),
              recordedBy: person(disposal.recordedById),
              entryId: disposal.entryId,
            }
          : null,
        removalReason: row.removalReason,
        entryId: row.entryId,
        createdBy: person(row.createdById),
        createdAt: row.createdAt.toISOString(),
        actions: {
          edit: active && manages,
          maintain: active && manages,
          remove: active && manages && !posted.has(row.id),
          dispose: active && disposes && !open,
          undoDisposal: row.status === "DISPOSED" && disposes,
        },
      };
    });
  }
}

function sumCost(assets: ReadonlyArray<{ cost: Prisma.Decimal }>) {
  return assets.reduce((sum, asset) => sum.plus(asset.cost), ZERO);
}

function stateOf(status: string, underMaintenance: boolean): AssetState {
  if (status === "DISPOSED" || status === "REMOVED") return status;
  return underMaintenance ? "MAINTENANCE" : "IN_USE";
}

// Without a state: everything but what was removed as a mistake.
function stateFilter(
  state: AssetState | undefined,
): Prisma.FixedAssetWhereInput {
  switch (state) {
    case "IN_USE":
      return { status: "ACTIVE", maintenance: { none: { endedOn: null } } };
    case "MAINTENANCE":
      return { status: "ACTIVE", maintenance: { some: { endedOn: null } } };
    case "DISPOSED":
    case "REMOVED":
      return { status: state };
    default:
      return { status: { not: "REMOVED" } };
  }
}
