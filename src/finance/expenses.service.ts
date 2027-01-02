import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { assertBranch, branchFilter, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, isDateString, toDbDate, todayIn } from '../common/dates';
import { fmt, toMoney, ZERO } from '../common/money';
import { pageWindow } from '../common/pagination';
import { OutboxService } from '../events/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateExpenseCategoryDto, ExpenseMethod, ExpenseStatus, ListExpensesDto, RecordExpenseDto, UpdateExpenseCategoryDto, UpdateExpenseSettingsDto,
} from './expenses.dto';
import type {
  ExpenseAccountResponse, ExpenseCategoryResponse, ExpenseOptionsResponse, ExpensePageResponse, ExpenseResponse, ExpenseSettingsResponse,
} from './expenses.response';
import { ACCOUNTS, LedgerService, METHOD_ACCOUNT } from './ledger.service';

// EXP-01 (owner approval 2026-12-25, "ابنِ المصروفات"): what the club spends, per branch and in the branch's currency.
//   * Recording: a holder of expense.record. At or under the branch's limit it is approved and posted at once; above it
//     the expense waits for a holder of expense.approve. Someone who approves in that branch posts their own at once.
//   * Approving: nobody approves or rejects an expense they recorded.
//   * Posting: one entry, debit the category's expense account, credit cash, bank or wallet, through LedgerService. Net
//     profit in the reports counts it on the day it is posted; the day on the receipt is kept beside it.
//   * Cash leaves the branch's open drawer when the expense is posted, and closing the drawer expects that much less
//     (FinanceService.closeSession).
//   * Taking back an approved expense posts the opposite entry and returns the cash to the drawer open that day.
//     Nothing is deleted.
//   * A payment to a supplier (INV-01) is an expense that names its purchase; everything above holds for it too.

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

export const DEFAULT_EXPENSE_SETTINGS = {
  enabled: true, approvalLimit: ZERO, referenceRequired: true, payeeRequired: false, noteRequired: false, backdateDays: 31,
} as const;

// Salaries are posted by payroll, cash over or short by closing the drawer, and the loss on an asset by letting it go
// (FIN-PAGES-01), so no category uses their accounts.
const RESERVED_ACCOUNTS: string[] = [ACCOUNTS.SALARIES_EXPENSE, ACCOUNTS.ASSET_LOSS, ACCOUNTS.CASH_OVER_SHORT];

const EXPENSE_INCLUDE = {
  branch: { select: { name: true } },
  category: { select: { id: true, nameAr: true, nameEn: true, accountCode: true } },
  purchase: { select: { id: true, purchaseNo: true } },
} satisfies Prisma.ExpenseInclude;
type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof EXPENSE_INCLUDE }>;

// An amount above the limit waits, unless the person recording it approves expenses in that branch themselves.
export function needsApproval(amount: Prisma.Decimal, limit: Prisma.Decimal, approves: boolean): boolean {
  return !approves && amount.greaterThan(limit);
}

// The day on the receipt: a real day, not after today, and at most backdateDays ago. Returns what is wrong, or null.
export function spentOnProblem(spentOn: string, today: string, backdateDays: number): string | null {
  if (!isDateString(spentOn)) return 'spentOn is not a real date';
  if (spentOn > today) return 'The expense date cannot be in the future';
  if (spentOn < addDays(today, -backdateDays)) return `The expense date can be at most ${backdateDays} days ago (expense settings)`;
  return null;
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // ---------- Settings ----------

  async options(actor: StaffContext, branchId: string, now = new Date()): Promise<ExpenseOptionsResponse> {
    assertBranch(actor, branchId);
    const branch = await this.branch(this.prisma, branchId);
    const [settings, drawer, categories] = await Promise.all([
      this.loadSettings(this.prisma, branchId),
      this.prisma.cashSession.count({ where: { branchId, openMarker: 'OPEN' } }),
      this.prisma.expenseCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }] }),
    ]);
    return {
      ...settingsView(branch, settings), today: todayIn(branch.timezone, now), drawerOpen: drawer > 0,
      approves: hasPermission(actor, 'expense.approve', branchId), categories: categories.map(categoryView),
    };
  }

  async settings(actor: StaffContext, branchId: string): Promise<ExpenseSettingsResponse> {
    assertBranch(actor, branchId);
    return settingsView(await this.branch(this.prisma, branchId), await this.loadSettings(this.prisma, branchId));
  }

  async updateSettings(actor: StaffContext, dto: UpdateExpenseSettingsDto): Promise<ExpenseSettingsResponse> {
    assertBranch(actor, dto.branchId);
    return this.prisma.$transaction(async (tx) => {
      const branch = await this.branch(tx, dto.branchId);
      const before = settingsView(branch, await this.loadSettings(tx, branch.id));
      const data = {
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
        ...(dto.approvalLimit !== undefined ? { approvalLimit: toMoney(dto.approvalLimit) } : {}),
        ...(dto.referenceRequired !== undefined ? { referenceRequired: dto.referenceRequired } : {}),
        ...(dto.payeeRequired !== undefined ? { payeeRequired: dto.payeeRequired } : {}),
        ...(dto.noteRequired !== undefined ? { noteRequired: dto.noteRequired } : {}),
        ...(dto.backdateDays !== undefined ? { backdateDays: dto.backdateDays } : {}),
        updatedById: actor.userId,
      };
      await tx.expenseSettings.upsert({ where: { branchId: branch.id }, create: { branchId: branch.id, ...data }, update: data });
      const after = settingsView(branch, await this.loadSettings(tx, branch.id));
      await this.audit.record({
        action: 'EXPENSE_SETTINGS_UPDATED', entity: 'expense_settings', entityId: branch.id, branchId: branch.id, data: { before: { ...before }, after: { ...after } },
      }, tx);
      return after;
    });
  }

  async categories(): Promise<ExpenseCategoryResponse[]> {
    const rows = await this.prisma.expenseCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }] });
    return rows.map(categoryView);
  }

  async accounts(): Promise<ExpenseAccountResponse[]> {
    return this.prisma.ledgerAccount.findMany({
      where: { type: 'EXPENSE', isPosting: true, isActive: true, code: { notIn: RESERVED_ACCOUNTS } },
      select: { code: true, name: true },
      orderBy: { code: 'asc' },
    });
  }

  async createCategory(dto: CreateExpenseCategoryDto): Promise<ExpenseCategoryResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertExpenseAccount(tx, dto.accountCode);
      const last = await tx.expenseCategory.aggregate({ _max: { sortOrder: true } });
      const row = await tx.expenseCategory.create({
        data: { nameAr: dto.nameAr, nameEn: dto.nameEn || null, accountCode: dto.accountCode, sortOrder: (last._max.sortOrder ?? 0) + 10 },
      });
      await this.audit.record({ action: 'EXPENSE_CATEGORY_CREATED', entity: 'expense_category', entityId: row.id, data: { ...categoryView(row) } }, tx);
      return categoryView(row);
    });
  }

  // A category is switched off, never deleted: its past expenses keep their name. Another account counts from the next
  // expense; what is already posted stays where it is.
  async updateCategory(id: string, dto: UpdateExpenseCategoryDto): Promise<ExpenseCategoryResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.expenseCategory.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Expense category not found');
      if (dto.accountCode !== undefined && dto.accountCode !== before.accountCode) await this.assertExpenseAccount(tx, dto.accountCode);
      const row = await tx.expenseCategory.update({
        where: { id },
        data: {
          ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr } : {}),
          ...(dto.nameEn !== undefined ? { nameEn: dto.nameEn || null } : {}),
          ...(dto.accountCode !== undefined ? { accountCode: dto.accountCode } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.audit.record({
        action: 'EXPENSE_CATEGORY_UPDATED', entity: 'expense_category', entityId: id, data: { before: { ...categoryView(before) }, after: { ...categoryView(row) } },
      }, tx);
      return categoryView(row);
    });
  }

  // ---------- Reading ----------

  async list(actor: StaffContext, dto: ListExpensesDto): Promise<ExpensePageResponse> {
    if (dto.branchId) assertBranch(actor, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const scope: Prisma.ExpenseWhereInput = dto.branchId ? { branchId: dto.branchId } : (branchFilter(actor) as Prisma.ExpenseWhereInput);
    const text: Prisma.StringFilter<'Expense'> | null = dto.q ? { contains: dto.q, mode: 'insensitive' } : null;
    const filters: Prisma.ExpenseWhereInput = {
      ...scope,
      ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
      ...(dto.method ? { method: dto.method } : {}),
      ...(dto.from || dto.to ? { spentOn: { ...(dto.from ? { gte: this.day(dto.from) } : {}), ...(dto.to ? { lte: this.day(dto.to) } : {}) } } : {}),
      ...(text ? { OR: [{ expenseNo: text }, { payee: text }, { reference: text }, { note: text }] } : {}),
    };
    const where = { ...filters, ...(dto.status ? { status: dto.status } : {}) };
    const [total, rows, sums, pendingCount] = await Promise.all([
      this.prisma.expense.count({ where }),
      this.prisma.expense.findMany({ where, include: EXPENSE_INCLUDE, orderBy: [{ spentOn: 'desc' }, { requestedAt: 'desc' }, { id: 'asc' }], skip, take }),
      this.prisma.expense.groupBy({ by: ['categoryId', 'currency'], where: { ...filters, status: 'APPROVED' }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.expense.count({ where: { ...scope, status: 'PENDING' } }),
    ]);
    const categories = await this.prisma.expenseCategory.findMany({ where: { id: { in: [...new Set(sums.map((s) => s.categoryId))] } } });
    const byId = new Map(categories.map((c) => [c.id, c]));
    const totals = sums
      .sort((a, b) => a.currency.localeCompare(b.currency) || (b._sum.amount ?? ZERO).comparedTo(a._sum.amount ?? ZERO))
      .map((s) => ({
        categoryId: s.categoryId, nameAr: byId.get(s.categoryId)?.nameAr ?? '', nameEn: byId.get(s.categoryId)?.nameEn ?? null,
        currency: s.currency, amount: fmt(s._sum.amount), count: s._count._all,
      }));
    return { items: await this.views(this.prisma, actor, rows), total, page, pageSize, totals, pendingCount };
  }

  // ---------- Recording and deciding ----------

  // `purchase` runs first, inside the transaction: it locks the purchase being paid, checks what is still owed and
  // returns its id.
  async record(actor: StaffContext, dto: RecordExpenseDto, now = new Date(), purchase?: (tx: Tx) => Promise<string>): Promise<ExpenseResponse> {
    assertBranch(actor, dto.branchId);
    const amount = toMoney(dto.amount);
    if (amount.isZero()) throw new BadRequestException('amount must be greater than zero');
    return this.prisma.$transaction(async (tx) => {
      const purchaseId = purchase ? await purchase(tx) : null;
      const branch = await this.branch(tx, dto.branchId);
      if (!branch.isActive) throw new BadRequestException('Unknown or inactive branch');
      const settings = await this.loadSettings(tx, branch.id);
      if (!settings.enabled) throw new ConflictException('Expenses are switched off for this branch (expense settings)');
      const category = await tx.expenseCategory.findUnique({ where: { id: dto.categoryId } });
      if (!category?.isActive) throw new BadRequestException('Unknown or switched-off expense category');
      const problem = spentOnProblem(dto.spentOn, todayIn(branch.timezone, now), settings.backdateDays);
      if (problem) throw new BadRequestException(problem);
      if (settings.payeeRequired && !dto.payee) throw new BadRequestException('Write who was paid (expense settings)');
      if (settings.noteRequired && !dto.note) throw new BadRequestException('Write a note (expense settings)');
      if (settings.referenceRequired && dto.method !== 'CASH' && !dto.reference) {
        throw new BadRequestException('A bank transfer or wallet payment needs its reference number (expense settings)');
      }
      const approves = hasPermission(actor, 'expense.approve', branch.id);
      const waits = needsApproval(amount, settings.approvalLimit, approves);
      const id = randomUUID();
      const expenseNo = await this.nextNo(tx, branch.id, branch.code);
      const row = {
        id, branchId: branch.id, expenseNo, categoryId: category.id, amount, currency: branch.currency, method: dto.method,
        payee: dto.payee || null, reference: dto.reference || null, note: dto.note || null, spentOn: toDbDate(dto.spentOn),
        approvalRequired: waits, requestedById: actor.userId, requestedAt: now, purchaseId,
      };
      // The entry comes first, so the row is written once in its final state and the CHECK constraints hold throughout.
      const posted = waits ? null : await this.post(tx, actor, { ...row, accountCode: category.accountCode });
      await tx.expense.create({ data: { ...row, ...(posted ? { status: 'APPROVED', ...posted } : {}) } });
      await this.audit.record({
        action: 'EXPENSE_RECORDED', entity: 'expense', entityId: id, branchId: branch.id,
        data: {
          expenseNo, categoryId: category.id, amount: fmt(amount), currency: branch.currency, method: dto.method, spentOn: dto.spentOn,
          purchaseId, status: waits ? 'PENDING' : 'APPROVED', approvalLimit: fmt(settings.approvalLimit), journalEntryId: posted?.entryId ?? null,
        },
      }, tx);
      return this.one(tx, actor, id);
    });
  }

  async approve(actor: StaffContext, id: string, note?: string, now = new Date()): Promise<ExpenseResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, actor, id, 'expense.approve');
      this.assertNotOwn(actor, row);
      const posted = await this.post(tx, actor, { ...row, accountCode: row.category.accountCode });
      await tx.expense.update({ where: { id }, data: { status: 'APPROVED', decidedById: actor.userId, decidedAt: now, decisionNote: note || null, ...posted } });
      await this.audit.record({
        action: 'EXPENSE_APPROVED', entity: 'expense', entityId: id, branchId: row.branchId,
        data: { expenseNo: row.expenseNo, amount: fmt(row.amount), currency: row.currency, method: row.method, requestedById: row.requestedById, journalEntryId: posted.entryId },
      }, tx);
      return this.one(tx, actor, id);
    });
  }

  async reject(actor: StaffContext, id: string, note: string, now = new Date()): Promise<ExpenseResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, actor, id, 'expense.approve');
      this.assertNotOwn(actor, row);
      await tx.expense.update({ where: { id }, data: { status: 'REJECTED', decidedById: actor.userId, decidedAt: now, decisionNote: note } });
      await this.audit.record({
        action: 'EXPENSE_REJECTED', entity: 'expense', entityId: id, branchId: row.branchId, data: { expenseNo: row.expenseNo, amount: fmt(row.amount), currency: row.currency, note },
      }, tx);
      return this.one(tx, actor, id);
    });
  }

  async withdraw(actor: StaffContext, id: string, now = new Date()): Promise<ExpenseResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, actor, id, 'expense.record');
      if (row.requestedById !== actor.userId) throw new ForbiddenException('Only the person who recorded an expense withdraws it');
      await tx.expense.update({ where: { id }, data: { status: 'CANCELLED', decidedById: actor.userId, decidedAt: now } });
      await this.audit.record({ action: 'EXPENSE_WITHDRAWN', entity: 'expense', entityId: id, branchId: row.branchId, data: { expenseNo: row.expenseNo } }, tx);
      return this.one(tx, actor, id);
    });
  }

  async reverse(actor: StaffContext, id: string, reason: string, now = new Date()): Promise<ExpenseResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, 'expense.reverse');
      if (row.status !== 'APPROVED' || !row.entryId) {
        throw new ConflictException(row.status === 'REVERSED' ? 'This expense was already reversed' : 'Only an approved expense can be reversed');
      }
      // FIN-PAGES-01: an asset took its cost out of this expense, so it is removed first.
      if ((await tx.fixedAsset.count({ where: { expenseId: id, status: { not: 'REMOVED' } } })) > 0) {
        throw new ConflictException('An asset was made of this expense; remove the asset first');
      }
      const reversalCashSessionId = row.method === 'CASH' ? await this.lockOpenDrawer(tx, row.branchId) : null;
      const reversalEntryId = await this.ledger.reverse(tx, row.entryId, 'EXPENSE_REVERSAL', actor.userId, `expense ${row.expenseNo} reversed`);
      await tx.expense.update({
        where: { id }, data: { status: 'REVERSED', reversedById: actor.userId, reversedAt: now, reversalReason: reason, reversalCashSessionId, reversalEntryId },
      });
      await this.audit.record({
        action: 'EXPENSE_REVERSED', entity: 'expense', entityId: id, branchId: row.branchId,
        data: { expenseNo: row.expenseNo, amount: fmt(row.amount), currency: row.currency, method: row.method, reason, journalEntryId: reversalEntryId },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'finance.expense.reversed', aggregateType: 'expense', aggregateId: id, branchId: row.branchId, currency: row.currency,
        payload: { expenseId: id, branchId: row.branchId, amount: fmt(row.amount), currency: row.currency },
      });
      return this.one(tx, actor, id);
    });
  }

  // ---------- Parts ----------

  private async post(
    tx: Tx, actor: StaffContext,
    e: { id: string; expenseNo: string; branchId: string; categoryId: string; amount: Prisma.Decimal; currency: string; method: string; accountCode: string },
  ): Promise<{ entryId: string; cashSessionId: string | null }> {
    const method = e.method as ExpenseMethod;
    const cashSessionId = method === 'CASH' ? await this.lockOpenDrawer(tx, e.branchId) : null;
    const entryId = await this.ledger.post(tx, {
      branchId: e.branchId, currency: e.currency, sourceType: 'EXPENSE', sourceId: e.id, memo: `expense ${e.expenseNo}`, createdById: actor.userId,
      lines: [{ account: e.accountCode, debit: e.amount }, { account: METHOD_ACCOUNT[method], credit: e.amount }],
    });
    await this.outbox.append(tx, {
      eventType: 'finance.expense.posted', aggregateType: 'expense', aggregateId: e.id, branchId: e.branchId, currency: e.currency,
      payload: { expenseId: e.id, branchId: e.branchId, categoryId: e.categoryId, amount: fmt(e.amount), currency: e.currency, method },
    });
    return { entryId, cashSessionId };
  }

  // Closing takes the same row FOR UPDATE, so an expense is either counted in the drawer's expected cash or refused.
  private async lockOpenDrawer(tx: Tx, branchId: string): Promise<string> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "cash_sessions" WHERE "branch_id" = ${branchId}::uuid AND "open_marker" = 'OPEN' FOR SHARE`;
    if (rows.length === 0) throw new ConflictException('Cash moves through the open cash drawer; open a cash session at this branch first');
    return rows[0].id;
  }

  private async lock(tx: Tx, actor: StaffContext, id: string, permission: 'expense.approve' | 'expense.record' | 'expense.reverse'): Promise<ExpenseRow> {
    await tx.$queryRaw`SELECT 1 FROM "expenses" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.expense.findUnique({ where: { id }, include: EXPENSE_INCLUDE });
    if (!row || !canAccessBranch(actor, row.branchId) || !hasPermission(actor, permission, row.branchId)) throw new NotFoundException('Expense not found');
    return row;
  }

  private async lockPending(tx: Tx, actor: StaffContext, id: string, permission: 'expense.approve' | 'expense.record'): Promise<ExpenseRow> {
    const row = await this.lock(tx, actor, id, permission);
    if (row.status !== 'PENDING') throw new ConflictException('This expense was already decided');
    return row;
  }

  private assertNotOwn(actor: StaffContext, row: ExpenseRow): void {
    if (row.requestedById === actor.userId) throw new ForbiddenException('Nobody decides an expense they recorded');
  }

  private async nextNo(tx: Tx, branchId: string, branchCode: string): Promise<string> {
    const rows = await tx.$queryRaw<{ n: number }[]>`
      INSERT INTO "branch_counters" ("branch_id", "kind", "next") VALUES (${branchId}::uuid, 'expense', 2)
      ON CONFLICT ("branch_id", "kind") DO UPDATE SET "next" = "branch_counters"."next" + 1
      RETURNING "next" - 1 AS n`;
    return `${branchCode}-EXP-${String(rows[0].n).padStart(6, '0')}`;
  }

  private day(value: string): Date {
    if (!isDateString(value)) throw new BadRequestException(`${value} is not a real date`);
    return toDbDate(value);
  }

  private async branch(db: Db, id: string): Promise<{ id: string; code: string; currency: string; timezone: string; isActive: boolean }> {
    const branch = await db.branch.findUnique({ where: { id }, select: { id: true, code: true, currency: true, timezone: true, isActive: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  private async loadSettings(db: Db, branchId: string): Promise<SettingsValues> {
    return (await db.expenseSettings.findUnique({ where: { branchId } })) ?? DEFAULT_EXPENSE_SETTINGS;
  }

  private async assertExpenseAccount(tx: Tx, code: string): Promise<void> {
    const account = await tx.ledgerAccount.findUnique({ where: { code } });
    if (!account || account.type !== 'EXPENSE' || !account.isPosting || !account.isActive || RESERVED_ACCOUNTS.includes(code)) {
      throw new BadRequestException('Choose one of the expense accounts');
    }
  }

  private async one(db: Db, actor: StaffContext, id: string): Promise<ExpenseResponse> {
    const row = await db.expense.findUniqueOrThrow({ where: { id }, include: EXPENSE_INCLUDE });
    return (await this.views(db, actor, [row]))[0];
  }

  private async views(db: Db, actor: StaffContext, rows: ExpenseRow[]): Promise<ExpenseResponse[]> {
    const ids = [...new Set(rows.flatMap((r) => [r.requestedById, r.decidedById, r.reversedById]).filter((v): v is string => Boolean(v)))];
    const people = ids.length === 0 ? [] : await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, phone: true } });
    const names = new Map(people.map((p) => [p.id, p.fullName ?? p.phone]));
    const person = (id: string) => ({ id, name: names.get(id) ?? null });
    return rows.map((r): ExpenseResponse => {
      const own = r.requestedById === actor.userId;
      const decides = r.status === 'PENDING' && !own && hasPermission(actor, 'expense.approve', r.branchId);
      return {
        id: r.id, expenseNo: r.expenseNo, branchId: r.branchId, branchName: r.branch.name,
        category: { id: r.category.id, nameAr: r.category.nameAr, nameEn: r.category.nameEn },
        amount: fmt(r.amount), currency: r.currency, method: r.method as ExpenseMethod, payee: r.payee, reference: r.reference, note: r.note,
        purchase: r.purchase, spentOn: fromDbDate(r.spentOn), status: r.status as ExpenseStatus, requestedBy: person(r.requestedById), requestedAt: r.requestedAt.toISOString(),
        decidedBy: r.decidedById ? person(r.decidedById) : null, decidedAt: r.decidedAt?.toISOString() ?? null, decisionNote: r.decisionNote,
        reversedBy: r.reversedById ? person(r.reversedById) : null, reversedAt: r.reversedAt?.toISOString() ?? null, reversalReason: r.reversalReason,
        actions: {
          approve: decides, reject: decides,
          withdraw: r.status === 'PENDING' && own && hasPermission(actor, 'expense.record', r.branchId),
          reverse: r.status === 'APPROVED' && hasPermission(actor, 'expense.reverse', r.branchId),
        },
      };
    });
  }
}

type SettingsValues = {
  enabled: boolean; approvalLimit: Prisma.Decimal; referenceRequired: boolean; payeeRequired: boolean; noteRequired: boolean; backdateDays: number;
};

function settingsView(branch: { id: string; currency: string }, s: SettingsValues): ExpenseSettingsResponse {
  return {
    branchId: branch.id, currency: branch.currency, enabled: s.enabled, approvalLimit: fmt(s.approvalLimit),
    referenceRequired: s.referenceRequired, payeeRequired: s.payeeRequired, noteRequired: s.noteRequired, backdateDays: s.backdateDays,
  };
}

function categoryView(c: { id: string; nameAr: string; nameEn: string | null; accountCode: string; isActive: boolean }): ExpenseCategoryResponse {
  return { id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, accountCode: c.accountCode, isActive: c.isActive };
}
