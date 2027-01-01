import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { monthDate } from "../commissions/commission-events";
import { fromDbDate, todayIn } from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { pageWindow } from "../common/pagination";
import {
  ACCOUNTS,
  LedgerService,
  METHOD_ACCOUNT,
} from "../finance/ledger.service";
import { lockPayrollMonth, PayrollService } from "../hr/payroll.service";
import { PrismaService } from "../prisma/prisma.service";
import type {
  AskAdvanceDto,
  ListAdvancesDto,
  PayAdvanceDto,
  RecordAdvanceDto,
  ReturnAdvanceDto,
  UpdateAdvanceSettingsDto,
} from "./advances.dto";
import type {
  AdvanceOptionsResponse,
  AdvancePageResponse,
  AdvancePersonResponse,
  AdvanceResponse,
  AdvanceSettingsResponse,
  MyAdvancesResponse,
} from "./advances.response";
import {
  advanceProblem,
  advanceRoom,
  COUNTED_STATUSES,
  DEFAULT_ADVANCE_RULES,
  isExpired,
  type AdvanceMethod,
  type AdvanceProblem,
  type AdvanceRules,
  type AdvanceStatus,
} from "./advances.rules";

// ADV-01 (owner's rule, 2027-01-01, "ابنِ سلفة الشهر"): part of a month's salary paid early and taken whole from that same
// month's payslip.
//   * Asking: an employee for themselves (advance.own), or a holder of advance.record for somebody. Up to the branch's
//     percentage of the month's base pay, over every advance of the month.
//   * Approving: a holder of advance.approve, never for themselves. What such a person records for somebody else is
//     approved at once.
//   * Paying: a holder of advance.pay, never to themselves, inside the month and before its payroll is reviewed. Cash
//     leaves the open drawer. One entry through LedgerService: debit staff advances, credit cash, bank or wallet. It is
//     money the employee owes, not an expense.
//   * Taking it back: payroll puts the month's advances on the payslip as one line (advance-payroll.ts) and its approval
//     closes the debt. An employee who gives the money back first has the opposite entry posted, and owes nothing.

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

interface BranchFacts {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  isActive: boolean;
}

const ADVANCE_INCLUDE = {
  branch: { select: { name: true, timezone: true } },
  employeeProfile: { select: { id: true, fullName: true, userId: true } },
  slip: {
    select: {
      period: { select: { year: true, month: true, status: true } },
    },
  },
} satisfies Prisma.SalaryAdvanceInclude;
type AdvanceRow = Prisma.SalaryAdvanceGetPayload<{
  include: typeof ADVANCE_INCLUDE;
}>;

const PROBLEMS: Record<AdvanceProblem, string> = {
  OFF: "Salary advances are switched off for this branch (advance settings)",
  DAYS: "Advances are not taken on this day of the month (advance settings)",
  NO_SALARY:
    "An advance needs an approved monthly salary in the currency of the branch",
  TIMES: "No more advances this month (advance settings)",
  FULL: "The month's limit for advances is used up",
};

@Injectable()
export class AdvancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly payroll: PayrollService,
  ) {}

  // ---------- Settings ----------

  async settings(
    actor: StaffContext,
    branchId: string,
  ): Promise<AdvanceSettingsResponse> {
    assertBranch(actor, branchId);
    const branch = await this.branch(this.prisma, branchId);
    return settingsView(branch, await this.rules(this.prisma, branchId));
  }

  async options(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<AdvanceOptionsResponse> {
    const settings = await this.settings(actor, branchId);
    const [branch, drawer] = await Promise.all([
      this.branch(this.prisma, branchId),
      this.prisma.cashSession.count({
        where: { branchId, openMarker: "OPEN" },
      }),
    ]);
    return {
      ...settings,
      today: todayIn(branch.timezone, now),
      drawerOpen: drawer > 0,
      approves: hasPermission(actor, "advance.approve", branchId),
    };
  }

  async updateSettings(
    actor: StaffContext,
    dto: UpdateAdvanceSettingsDto,
  ): Promise<AdvanceSettingsResponse> {
    assertBranch(actor, dto.branchId);
    return this.prisma.$transaction(async (tx) => {
      const branch = await this.branch(tx, dto.branchId);
      const current = await this.rules(tx, branch.id);
      const before = settingsView(branch, current);
      const fromDay = dto.fromDay ?? current.fromDay;
      const untilDay = dto.untilDay ?? current.untilDay;
      if (fromDay > untilDay)
        throw new BadRequestException(
          "The first day comes before the last day, or is the same",
        );
      const maxPercent = dto.maxPercent
        ? new Prisma.Decimal(dto.maxPercent)
        : undefined;
      if (maxPercent?.isZero())
        throw new BadRequestException("maxPercent must be greater than zero");
      const data = {
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
        ...(maxPercent ? { maxPercent } : {}),
        ...(dto.maxPerMonth !== undefined
          ? { maxPerMonth: dto.maxPerMonth }
          : {}),
        fromDay,
        untilDay,
        ...(dto.staffMayAsk !== undefined
          ? { staffMayAsk: dto.staffMayAsk }
          : {}),
        ...(dto.reasonRequired !== undefined
          ? { reasonRequired: dto.reasonRequired }
          : {}),
        ...(dto.referenceRequired !== undefined
          ? { referenceRequired: dto.referenceRequired }
          : {}),
        updatedById: actor.userId,
      };
      await tx.salaryAdvanceSettings.upsert({
        where: { branchId: branch.id },
        create: { branchId: branch.id, ...data },
        update: data,
      });
      const after = settingsView(branch, await this.rules(tx, branch.id));
      await this.audit.record(
        {
          action: "ADVANCE_SETTINGS_UPDATED",
          entity: "salary_advance_settings",
          entityId: branch.id,
          branchId: branch.id,
          data: { before: { ...before }, after: { ...after } },
        },
        tx,
      );
      return after;
    });
  }

  // ---------- Reading ----------

  async list(
    actor: StaffContext,
    dto: ListAdvancesDto,
    now = new Date(),
  ): Promise<AdvancePageResponse> {
    assertBranch(actor, dto.branchId);
    const branch = await this.branch(this.prisma, dto.branchId);
    const month = monthDate(monthOf(branch, now));
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.SalaryAdvanceWhereInput = {
      branchId: branch.id,
      ...(dto.month ? { month: monthDate(dto.month) } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.q
        ? {
            employeeProfile: {
              fullName: { contains: dto.q, mode: "insensitive" },
            },
          }
        : {}),
    };
    const sum = async (filter: Prisma.SalaryAdvanceWhereInput) => {
      const result = await this.prisma.salaryAdvance.aggregate({
        where: { ...filter, branchId: branch.id, currency: branch.currency },
        _count: { _all: true },
        _sum: { amount: true },
      });
      return { count: result._count._all, amount: fmt(result._sum.amount) };
    };
    const [total, rows, waiting, toPay, paid, owed] = await Promise.all([
      this.prisma.salaryAdvance.count({ where }),
      this.prisma.salaryAdvance.findMany({
        where,
        include: ADVANCE_INCLUDE,
        orderBy: [{ requestedAt: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
      sum({ status: "PENDING", month }),
      sum({ status: "APPROVED", month }),
      sum({ status: "PAID", month }),
      sum({
        status: "PAID",
        OR: [
          { payrollSlipId: null },
          {
            slip: {
              period: { status: { notIn: ["APPROVED", "CLOSED"] } },
            },
          },
        ],
      }),
    ]);
    return {
      items: await this.views(this.prisma, actor, rows, now),
      total,
      page,
      pageSize,
      currency: branch.currency,
      waiting,
      toPay,
      paid,
      owed,
    };
  }

  // Everybody the branch pays this month. What each can still take would tell the salary, so only a reader of payroll
  // gets it; the form says who cannot take one, without a number.
  async people(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<AdvancePersonResponse[]> {
    assertBranch(actor, branchId);
    const branch = await this.branch(this.prisma, branchId);
    const month = monthOf(branch, now);
    const [rules, payees] = await Promise.all([
      this.rules(this.prisma, branch.id),
      this.payroll.payees(this.prisma, branch, month),
    ]);
    const counted = await this.prisma.salaryAdvance.findMany({
      where: {
        month: monthDate(month),
        status: { in: COUNTED_STATUSES },
        employeeProfileId: { in: payees.map((one) => one.employeeProfileId) },
      },
      select: { employeeProfileId: true, amount: true },
    });
    const seesPay = hasPermission(actor, "hr.payroll.read", branch.id);
    return payees.map((payee) => {
      const room = advanceRoom(
        payee.basePay,
        rules,
        counted.filter(
          (one) => one.employeeProfileId === payee.employeeProfileId,
        ),
      );
      return {
        employeeProfileId: payee.employeeProfileId,
        name: payee.fullName,
        available: seesPay ? fmt(room.left) : null,
        problem: advanceProblem(rules, dayOf(branch, now), room),
      };
    });
  }

  async mine(
    actor: StaffContext,
    now = new Date(),
  ): Promise<MyAdvancesResponse> {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId: actor.userId },
      select: { id: true },
    });
    const branchId = profile
      ? await this.payroll.payingBranch(this.prisma, profile.id, now)
      : null;
    const branch = branchId ? await this.branch(this.prisma, branchId) : null;
    const rows = profile
      ? await this.prisma.salaryAdvance.findMany({
          where: { employeeProfileId: profile.id },
          include: ADVANCE_INCLUDE,
          orderBy: [{ requestedAt: "desc" }, { id: "asc" }],
          take: 24,
        })
      : [];
    const items = await this.views(this.prisma, actor, rows, now);
    const rules = branch
      ? await this.rules(this.prisma, branch.id)
      : DEFAULT_ADVANCE_RULES;
    const room =
      branch && profile
        ? await this.room(this.prisma, branch, rules, profile.id, now)
        : null;
    return {
      branch: branch
        ? { id: branch.id, name: branch.name, currency: branch.currency }
        : null,
      month: branch ? monthOf(branch, now) : now.toISOString().slice(0, 7),
      enabled: rules.enabled,
      staffMayAsk: rules.staffMayAsk,
      reasonRequired: rules.reasonRequired,
      maxPercent: rules.maxPercent.toString(),
      maxPerMonth: rules.maxPerMonth,
      fromDay: rules.fromDay,
      untilDay: rules.untilDay,
      limit: fmt(room?.limit),
      available: fmt(room?.left),
      problem: branch
        ? advanceProblem(rules, dayOf(branch, now), room)
        : "NO_SALARY",
      items,
    };
  }

  // ---------- Asking ----------

  async ask(
    actor: StaffContext,
    dto: AskAdvanceDto,
    now = new Date(),
  ): Promise<AdvanceResponse> {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId: actor.userId },
      select: { id: true },
    });
    const branchId = profile
      ? await this.payroll.payingBranch(this.prisma, profile.id, now)
      : null;
    if (!profile || !branchId)
      throw new BadRequestException(PROBLEMS.NO_SALARY);
    const rules = await this.rules(this.prisma, branchId);
    if (rules.enabled && !rules.staffMayAsk)
      throw new ForbiddenException(
        "Employees do not ask for advances here; the manager records them (advance settings)",
      );
    return this.create(actor, branchId, profile.id, dto, now);
  }

  async record(
    actor: StaffContext,
    dto: RecordAdvanceDto,
    now = new Date(),
  ): Promise<AdvanceResponse> {
    assertBranch(actor, dto.branchId);
    return this.create(actor, dto.branchId, dto.employeeProfileId, dto, now);
  }

  private async create(
    actor: StaffContext,
    branchId: string,
    employeeProfileId: string,
    dto: AskAdvanceDto,
    now: Date,
  ): Promise<AdvanceResponse> {
    const amount = toMoney(dto.amount);
    if (amount.isZero())
      throw new BadRequestException("amount must be greater than zero");
    return this.prisma.$transaction(async (tx) => {
      const branch = await this.branch(tx, branchId);
      if (!branch.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      const rules = await this.rules(tx, branch.id);
      // One request at a time for each person, so two together cannot pass the month's limit.
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`advance:${employeeProfileId}`}, 0))) AS "advance_lock"`;
      const room = await this.room(tx, branch, rules, employeeProfileId, now);
      const problem = advanceProblem(rules, dayOf(branch, now), room);
      if (problem)
        throw problem === "OFF"
          ? new ConflictException(PROBLEMS.OFF)
          : new BadRequestException(PROBLEMS[problem]);
      // The figure itself would tell the salary to a manager who may not see it.
      if (room && amount.greaterThan(room.left))
        throw new BadRequestException(
          "This is more than what is left of the month's limit for advances",
        );
      if (rules.reasonRequired && !dto.reason)
        throw new BadRequestException("Write a reason (advance settings)");
      const employee = await tx.employeeProfile.findUniqueOrThrow({
        where: { id: employeeProfileId },
        select: { userId: true },
      });
      const approved =
        employee.userId !== actor.userId &&
        hasPermission(actor, "advance.approve", branch.id);
      const id = randomUUID();
      const month = monthOf(branch, now);
      await tx.salaryAdvance.create({
        data: {
          id,
          branchId: branch.id,
          employeeProfileId,
          month: monthDate(month),
          amount,
          currency: branch.currency,
          reason: dto.reason || null,
          requestedById: actor.userId,
          requestedAt: now,
          ...(approved
            ? { status: "APPROVED", decidedById: actor.userId, decidedAt: now }
            : {}),
        },
      });
      await this.log(tx, "ADVANCE_REQUESTED", id, branch.id, {
        employeeProfileId,
        month,
        amount: fmt(amount),
        currency: branch.currency,
        status: approved ? "APPROVED" : "PENDING",
      });
      return this.one(tx, actor, id, now);
    });
  }

  // ---------- Deciding ----------

  async approve(
    actor: StaffContext,
    id: string,
    note?: string,
    now = new Date(),
  ): Promise<AdvanceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "advance.approve");
      if (row.status !== "PENDING")
        throw new ConflictException("This advance was already decided");
      this.assertNotOwn(actor, row, "Nobody approves their own advance");
      this.assertThisMonth(row, now);
      if (!(await this.rules(tx, row.branchId)).enabled)
        throw new ConflictException(PROBLEMS.OFF);
      await tx.salaryAdvance.update({
        where: { id },
        data: {
          status: "APPROVED",
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note || null,
        },
      });
      await this.log(tx, "ADVANCE_APPROVED", id, row.branchId, facts(row));
      return this.one(tx, actor, id, now);
    });
  }

  // Also an approved one that nobody paid yet.
  async reject(
    actor: StaffContext,
    id: string,
    note: string,
    now = new Date(),
  ): Promise<AdvanceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "advance.approve");
      this.assertUnpaid(row);
      this.assertNotOwn(actor, row, "Nobody decides their own advance");
      await tx.salaryAdvance.update({
        where: { id },
        data: {
          status: "REJECTED",
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note,
        },
      });
      await this.log(tx, "ADVANCE_REJECTED", id, row.branchId, {
        ...facts(row),
        note,
      });
      return this.one(tx, actor, id, now);
    });
  }

  async withdraw(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<AdvanceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, null);
      if (!isOwn(actor, row) && row.requestedById !== actor.userId)
        throw new NotFoundException("Advance not found");
      this.assertUnpaid(row);
      await tx.salaryAdvance.update({
        where: { id },
        data: {
          status: "CANCELLED",
          decidedById: actor.userId,
          decidedAt: now,
        },
      });
      await this.log(tx, "ADVANCE_WITHDRAWN", id, row.branchId, facts(row));
      return this.one(tx, actor, id, now);
    });
  }

  // ---------- Money ----------

  async pay(
    actor: StaffContext,
    id: string,
    dto: PayAdvanceDto,
    now = new Date(),
  ): Promise<AdvanceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.salaryAdvance.findUnique({
        where: { id },
        select: { branchId: true, month: true },
      });
      if (!found) throw new NotFoundException("Advance not found");
      // Payroll calculates a month under the same lock and then locks its advances, so this takes them in that order.
      const month = fromDbDate(found.month).slice(0, 7);
      const payroll = await lockPayrollMonth(tx, found.branchId, month);
      const row = await this.lock(tx, actor, id, "advance.pay");
      if (row.status !== "APPROVED")
        throw new ConflictException(
          row.status === "PAID"
            ? "This advance was already paid"
            : "Only an approved advance is paid",
        );
      this.assertNotOwn(actor, row, "Nobody pays an advance to themselves");
      this.assertThisMonth(row, now);
      if (payroll && payroll.status !== "CALCULATED")
        throw new ConflictException(
          "The payroll of this month is already reviewed, so the advance can no longer be taken from it",
        );
      const reference = dto.reference || null;
      const rules = await this.rules(tx, row.branchId);
      if (dto.method !== "CASH" && rules.referenceRequired && !reference)
        throw new BadRequestException(
          "A bank transfer or wallet payment needs its reference number (advance settings)",
        );
      const cashSessionId =
        dto.method === "CASH"
          ? await this.lockOpenDrawer(tx, row.branchId)
          : null;
      const entryId = await this.ledger.post(tx, {
        branchId: row.branchId,
        currency: row.currency,
        sourceType: "SALARY_ADVANCE",
        sourceId: row.id,
        memo: `salary advance ${month}${reference ? ` ${reference}` : ""}`,
        createdById: actor.userId,
        lines: [
          { account: ACCOUNTS.STAFF_ADVANCES, debit: row.amount },
          { account: METHOD_ACCOUNT[dto.method], credit: row.amount },
        ],
      });
      await tx.salaryAdvance.update({
        where: { id },
        data: {
          status: "PAID",
          method: dto.method,
          reference,
          paidById: actor.userId,
          paidAt: now,
          cashSessionId,
          entryId,
        },
      });
      await this.log(tx, "ADVANCE_PAID", id, row.branchId, {
        ...facts(row),
        method: dto.method,
        journalEntryId: entryId,
      });
      return this.one(tx, actor, id, now);
    });
  }

  async giveBack(
    actor: StaffContext,
    id: string,
    dto: ReturnAdvanceDto,
    now = new Date(),
  ): Promise<AdvanceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, actor, id, "advance.pay");
      if (row.status !== "PAID")
        throw new ConflictException(
          row.status === "RETURNED"
            ? "This advance was already given back"
            : "Only a paid advance is given back",
        );
      this.assertNotOwn(actor, row, "Nobody takes back their own advance");
      if (row.slip)
        throw new ConflictException(
          isApproved(row.slip.period.status)
            ? "This advance was already taken from the salary"
            : "This advance is on a payslip; postpone its line in the payroll first",
        );
      const cashSessionId =
        dto.method === "CASH"
          ? await this.lockOpenDrawer(tx, row.branchId)
          : null;
      const entryId = await this.ledger.post(tx, {
        branchId: row.branchId,
        currency: row.currency,
        sourceType: "SALARY_ADVANCE_RETURN",
        sourceId: row.id,
        memo: `salary advance ${fromDbDate(row.month).slice(0, 7)} given back`,
        createdById: actor.userId,
        lines: [
          { account: METHOD_ACCOUNT[dto.method], debit: row.amount },
          { account: ACCOUNTS.STAFF_ADVANCES, credit: row.amount },
        ],
      });
      await tx.salaryAdvance.update({
        where: { id },
        data: {
          status: "RETURNED",
          returnMethod: dto.method,
          returnReason: dto.reason,
          returnedById: actor.userId,
          returnedAt: now,
          returnCashSessionId: cashSessionId,
          returnEntryId: entryId,
        },
      });
      await this.log(tx, "ADVANCE_RETURNED", id, row.branchId, {
        ...facts(row),
        method: dto.method,
        reason: dto.reason,
        journalEntryId: entryId,
      });
      return this.one(tx, actor, id, now);
    });
  }

  // ---------- Parts ----------

  // What is left of the month's limit, or null when the branch does not pay this person a monthly salary in its currency.
  private async room(
    db: Db,
    branch: BranchFacts,
    rules: AdvanceRules,
    employeeProfileId: string,
    now: Date,
  ) {
    const month = monthOf(branch, now);
    const payee = (await this.payroll.payees(db, branch, month)).find(
      (one) => one.employeeProfileId === employeeProfileId,
    );
    if (!payee) return null;
    const counted = await db.salaryAdvance.findMany({
      where: {
        employeeProfileId,
        month: monthDate(month),
        status: { in: COUNTED_STATUSES },
      },
      select: { amount: true },
    });
    return advanceRoom(payee.basePay, rules, counted);
  }

  // Closing the drawer takes the same row FOR UPDATE, so an advance is either in the drawer's expected cash or refused.
  private async lockOpenDrawer(tx: Tx, branchId: string): Promise<string> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "cash_sessions" WHERE "branch_id" = ${branchId}::uuid AND "open_marker" = 'OPEN' FOR SHARE`;
    if (rows.length === 0)
      throw new ConflictException(
        "Cash moves through the open cash drawer; open a cash session at this branch first",
      );
    return rows[0].id;
  }

  private async lock(
    tx: Tx,
    actor: StaffContext,
    id: string,
    permission: "advance.approve" | "advance.pay" | null,
  ): Promise<AdvanceRow> {
    await tx.$queryRaw`SELECT 1 FROM "salary_advances" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.salaryAdvance.findUnique({
      where: { id },
      include: ADVANCE_INCLUDE,
    });
    if (
      !row ||
      (permission !== null &&
        (!canAccessBranch(actor, row.branchId) ||
          !hasPermission(actor, permission, row.branchId)))
    )
      throw new NotFoundException("Advance not found");
    return row;
  }

  private assertNotOwn(
    actor: StaffContext,
    row: AdvanceRow,
    message: string,
  ): void {
    if (isOwn(actor, row)) throw new ForbiddenException(message);
  }

  private assertUnpaid(row: AdvanceRow): void {
    if (row.status !== "PENDING" && row.status !== "APPROVED")
      throw new ConflictException(
        row.status === "PAID" || row.status === "RETURNED"
          ? "This advance was already paid"
          : "This advance was already decided",
      );
  }

  private assertThisMonth(row: AdvanceRow, now: Date): void {
    if (
      isExpired(
        row.status,
        fromDbDate(row.month).slice(0, 7),
        monthOf(row.branch, now),
      )
    )
      throw new ConflictException(
        "The month of this advance is over; ask for a new one",
      );
  }

  private async branch(db: Db, id: string): Promise<BranchFacts> {
    const branch = await db.branch.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        currency: true,
        timezone: true,
        isActive: true,
      },
    });
    if (!branch) throw new NotFoundException("Branch not found");
    return branch;
  }

  private async rules(db: Db, branchId: string): Promise<AdvanceRules> {
    return (
      (await db.salaryAdvanceSettings.findUnique({ where: { branchId } })) ??
      DEFAULT_ADVANCE_RULES
    );
  }

  private async log(
    tx: Tx,
    action: string,
    id: string,
    branchId: string,
    data: Prisma.InputJsonObject,
  ): Promise<void> {
    await this.audit.record(
      { action, entity: "salary_advance", entityId: id, branchId, data },
      tx,
    );
  }

  private async one(
    db: Db,
    actor: StaffContext,
    id: string,
    now: Date,
  ): Promise<AdvanceResponse> {
    const row = await db.salaryAdvance.findUniqueOrThrow({
      where: { id },
      include: ADVANCE_INCLUDE,
    });
    return (await this.views(db, actor, [row], now))[0];
  }

  private async views(
    db: Db,
    actor: StaffContext,
    rows: AdvanceRow[],
    now: Date,
  ): Promise<AdvanceResponse[]> {
    const ids = [
      ...new Set(
        rows
          .flatMap((r) => [
            r.requestedById,
            r.decidedById,
            r.paidById,
            r.returnedById,
          ])
          .filter((id): id is string => id !== null),
      ),
    ];
    const people =
      ids.length === 0
        ? []
        : await db.user.findMany({
            where: { id: { in: ids } },
            select: { id: true, fullName: true, phone: true },
          });
    const names = new Map(people.map((p) => [p.id, p.fullName ?? p.phone]));
    const person = (id: string | null) =>
      id === null ? null : { id, name: names.get(id) ?? null };
    return rows.map((r): AdvanceResponse => {
      const month = fromDbDate(r.month).slice(0, 7);
      const own = isOwn(actor, r);
      const may = (permission: "advance.approve" | "advance.pay") =>
        !own && hasPermission(actor, permission, r.branchId);
      const expired = isExpired(r.status, month, monthOf(r.branch, now));
      const unpaid = r.status === "PENDING" || r.status === "APPROVED";
      return {
        id: r.id,
        branchId: r.branchId,
        branchName: r.branch.name,
        employee: {
          id: r.employeeProfile.id,
          name: r.employeeProfile.fullName,
        },
        month,
        amount: fmt(r.amount),
        currency: r.currency,
        reason: r.reason,
        status: r.status as AdvanceStatus,
        expired,
        requestedBy: person(r.requestedById) ?? {
          id: r.requestedById,
          name: null,
        },
        requestedAt: r.requestedAt.toISOString(),
        decidedBy: person(r.decidedById),
        decidedAt: r.decidedAt?.toISOString() ?? null,
        decisionNote: r.decisionNote,
        method: r.method as AdvanceMethod | null,
        reference: r.reference,
        paidBy: person(r.paidById),
        paidAt: r.paidAt?.toISOString() ?? null,
        returnMethod: r.returnMethod as AdvanceMethod | null,
        returnReason: r.returnReason,
        returnedBy: person(r.returnedById),
        returnedAt: r.returnedAt?.toISOString() ?? null,
        payslip: r.slip
          ? {
              month: `${r.slip.period.year}-${String(r.slip.period.month).padStart(2, "0")}`,
              approved: isApproved(r.slip.period.status),
            }
          : null,
        actions: {
          approve: r.status === "PENDING" && !expired && may("advance.approve"),
          reject: unpaid && may("advance.approve"),
          withdraw: unpaid && (own || r.requestedById === actor.userId),
          pay: r.status === "APPROVED" && !expired && may("advance.pay"),
          return: r.status === "PAID" && !r.slip && may("advance.pay"),
        },
      };
    });
  }
}

const monthOf = (branch: { timezone: string }, now: Date): string =>
  todayIn(branch.timezone, now).slice(0, 7);
const dayOf = (branch: { timezone: string }, now: Date): number =>
  Number(todayIn(branch.timezone, now).slice(8, 10));
const isOwn = (actor: StaffContext, row: AdvanceRow): boolean =>
  row.employeeProfile.userId === actor.userId;
const isApproved = (status: string): boolean =>
  status === "APPROVED" || status === "CLOSED";

const facts = (row: AdvanceRow): Prisma.InputJsonObject => ({
  employeeProfileId: row.employeeProfileId,
  month: fromDbDate(row.month).slice(0, 7),
  amount: fmt(row.amount),
  currency: row.currency,
});

function settingsView(
  branch: { id: string; currency: string },
  rules: AdvanceRules,
): AdvanceSettingsResponse {
  return {
    branchId: branch.id,
    currency: branch.currency,
    enabled: rules.enabled,
    maxPercent: rules.maxPercent.toString(),
    maxPerMonth: rules.maxPerMonth,
    fromDay: rules.fromDay,
    untilDay: rules.untilDay,
    staffMayAsk: rules.staffMayAsk,
    reasonRequired: rules.reasonRequired,
    referenceRequired: rules.referenceRequired,
  };
}
