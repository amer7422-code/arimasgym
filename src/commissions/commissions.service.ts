import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { branchStaff } from "../auth/branch-staff";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { todayIn } from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import { shiftMonth } from "../targets/targets.rules";
import {
  commissionEvents,
  loadRates,
  monthDate,
  type CommissionState,
  type FoundEvent,
} from "./commission-events";
import type {
  CommissionDetailQueryDto,
  CommissionsQueryDto,
  RateValuesDto,
  SetCommissionRatesDto,
} from "./commissions.dto";
import type {
  CommissionDetailResponse,
  CommissionPerson,
  CommissionRatesResponse,
  CommissionRatesView,
  CommissionsResponse,
  CommissionTotals,
  NoPayslipReason,
} from "./commissions.response";
import {
  commissionOf,
  isBlank,
  MONTHS_BACK,
  noSums,
  RATE_MONTHS_AHEAD,
  ratesFor,
  rowIn,
  startOf,
  type Commission,
  type CommissionSums,
  type RateRow,
  type Rates,
} from "./commissions.rules";

// COMM-01: what each seller and trainer earned on the money collected in a month, and the rates it follows. Nothing here
// pays anybody or writes to the ledger: payroll puts the commissions on the payslip (commission-payroll.ts) and pays them
// with the salary.
//
// Who may: commission.own reads one's own. commission.read reads everybody's at the branch. commission.manage writes the
// rates and reads everybody's too, but nobody writes an exception for themselves.

type Db = Prisma.TransactionClient | PrismaService;
type Branch = { id: string; name: string; timezone: string; currency: string };
type Found = { event: FoundEvent; commission: Commission };

/** Any of these earns commissions under one's own name. */
const EARNING = [
  "subscription.sell",
  "pos.sell",
  "service.sell",
  "service.booking.own",
] as const;

const DETAIL_LIMIT = 500;

@Injectable()
export class CommissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Reading ----------

  async month(
    actor: StaffContext,
    q: CommissionsQueryDto,
    now = new Date(),
  ): Promise<CommissionsResponse> {
    const branch = await this.branch(actor, q.branchId);
    const today = todayIn(branch.timezone, now);
    const month = q.month ?? today.slice(0, 7);
    const can = this.can(actor, branch.id);
    const rows = await loadRates(this.prisma, branch.id);
    const found = await this.found(
      rows,
      branch.id,
      month,
      can.seeAll ? undefined : actor.userId,
    );
    const ids = [...new Set(found.map((one) => one.event.userId))];
    const earnsHere = EARNING.some((code) =>
      hasPermission(actor, code, branch.id),
    );
    const everybody = ids.includes(actor.userId)
      ? ids
      : earnsHere
        ? [...ids, actor.userId]
        : ids;
    const [names, waiting] = await Promise.all([
      this.names(everybody),
      this.waitingFor(found, month),
    ]);
    const people = everybody.map((id): CommissionPerson => {
      const own = found.filter((one) => one.event.userId === id);
      const rates = ratesFor(rows, branch.id, id, month);
      return {
        user: { id, name: names.get(id) ?? null },
        totals: totalsOf(own, branch.currency),
        waitingFor: waiting.get(id) ?? null,
        rates: rates
          ? { active: true, ...ratesView(rates), own: rates.own }
          : null,
      };
    });
    return {
      branchId: branch.id,
      branchName: branch.name,
      currency: branch.currency,
      month,
      today,
      startsOn: startOf(rows, branch.id),
      active: rowIn(rows, branch.id, null, month)?.active ?? false,
      mine: people.find((one) => one.user.id === actor.userId) ?? null,
      people: can.seeAll
        ? people.filter((one) => ids.includes(one.user.id)).sort(byTotal)
        : [],
      totals: can.seeAll ? totalsOf(found, branch.currency) : [],
      can,
    };
  }

  /** Payment by payment and session by session, the newest first. */
  async detail(
    actor: StaffContext,
    q: CommissionDetailQueryDto,
    now = new Date(),
  ): Promise<CommissionDetailResponse> {
    const branch = await this.branch(actor, q.branchId);
    const userId = q.userId ?? actor.userId;
    if (userId !== actor.userId && !this.can(actor, branch.id).seeAll)
      throw new ForbiddenException("You can see your own commissions only");
    const month = q.month ?? todayIn(branch.timezone, now).slice(0, 7);
    const rows = await loadRates(this.prisma, branch.id);
    const found = (await this.found(rows, branch.id, month, userId))
      .filter((one) => !q.kind || one.event.kind === q.kind)
      .reverse();
    return {
      branchId: branch.id,
      userId,
      month,
      rows: found.slice(0, DETAIL_LIMIT).map(({ event, commission }) => ({
        source: event.source,
        sourceId: event.sourceId,
        kind: event.kind,
        date: todayIn(branch.timezone, event.at),
        title: event.title,
        member: event.member,
        base: event.base ? fmt(event.base) : null,
        rate: commission.rate ? fmt(commission.rate) : null,
        amount: fmt(commission.amount),
        currency: commission.currency,
        state: event.state,
      })),
      count: found.length,
      truncated: found.length > DETAIL_LIMIT,
    };
  }

  // ---------- The rates ----------

  async rates(
    actor: StaffContext,
    q: CommissionsQueryDto,
    now = new Date(),
  ): Promise<CommissionRatesResponse> {
    const branch = await this.branch(actor, q.branchId);
    const thisMonth = todayIn(branch.timezone, now).slice(0, 7);
    const month = q.month ?? thisMonth;
    const [rows, earners, settings] = await Promise.all([
      loadRates(this.prisma, branch.id),
      this.earnersAt(this.prisma, branch.id),
      this.prisma.subscriptionSettings.findFirst({
        select: { renewAutoTag: true },
      }),
    ]);
    const exceptions = new Map<string, RateRow>();
    for (const id of new Set(rows.map((row) => row.userId))) {
      if (id === null) continue;
      const row = rowIn(rows, branch.id, id, month);
      if (row && !isBlank(row)) exceptions.set(id, row);
    }
    const missing = [...exceptions.keys()].filter((id) => !earners.has(id));
    const names = new Map([...earners, ...(await this.names(missing))]);
    const branchRow = rowIn(rows, branch.id, null, month);
    return {
      branchId: branch.id,
      currency: branch.currency,
      month,
      firstMonth: thisMonth,
      lastMonth: shiftMonth(thisMonth, RATE_MONTHS_AHEAD),
      branch: branchRow ? rowView(branchRow) : null,
      people: [...names].map(([id, name]) => {
        const row = exceptions.get(id);
        return {
          user: { id, name },
          earns: earners.has(id),
          rates: row ? rowView(row) : null,
        };
      }),
      later: [
        ...new Set(
          rows
            .filter((row) => row.fromMonth > month)
            .map((row) => row.fromMonth),
        ),
      ].sort(),
      renewalsMarked: settings?.renewAutoTag ?? false,
    };
  }

  async setRates(
    actor: StaffContext,
    dto: SetCommissionRatesDto,
    now = new Date(),
  ): Promise<CommissionRatesResponse> {
    const branch = await this.branch(actor, dto.branchId);
    const thisMonth = todayIn(branch.timezone, now).slice(0, 7);
    if (dto.month < thisMonth)
      throw new BadRequestException("The month is over, so its rates stay");
    if (dto.month > shiftMonth(thisMonth, RATE_MONTHS_AHEAD))
      throw new BadRequestException(
        `Rates can be written at most ${RATE_MONTHS_AHEAD} months ahead`,
      );
    const entries: { userId: string | null; values: RateValuesDto }[] = [
      ...(dto.branch ? [{ userId: null, values: dto.branch }] : []),
      ...(dto.people ?? []).map((one) => ({ userId: one.userId, values: one })),
    ];
    if (entries.length === 0)
      throw new BadRequestException("There is nothing to save");
    if (entries.some((one) => one.userId === actor.userId))
      throw new ForbiddenException("Nobody sets their own commission");
    await this.prisma.$transaction(async (tx) => {
      // Two people writing the same branch's rates wait for each other.
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`commission-rates:${branch.id}`}, 0))) AS "rates_lock"`;
      const [rows, earners] = await Promise.all([
        loadRates(tx, branch.id),
        this.earnersAt(tx, branch.id),
      ]);
      for (const { userId, values } of entries) {
        const next = {
          active: values.active,
          subscriptions: numberOf(values.subscriptions),
          renewals: numberOf(values.renewals),
          shop: numberOf(values.shop),
          services: numberOf(values.services),
          sessionAmount: numberOf(values.sessionAmount),
        };
        const before = rowIn(rows, branch.id, userId, dto.month);
        if (userId !== null && !before && !earners.has(userId))
          throw new BadRequestException(
            "Rates can only be given to somebody who sells or trains at this branch",
          );
        if (
          before
            ? sameRates(before, next, branch.currency)
            : isNothing(userId, next)
        )
          continue;
        const data = {
          ...next,
          currency: branch.currency,
          updatedById: actor.userId,
        };
        const saved = await tx.commissionRate.findFirst({
          where: {
            branchId: branch.id,
            userId,
            fromMonth: monthDate(dto.month),
          },
          select: { id: true },
        });
        const row = saved
          ? await tx.commissionRate.update({ where: { id: saved.id }, data })
          : await tx.commissionRate.create({
              data: {
                ...data,
                branchId: branch.id,
                userId,
                fromMonth: monthDate(dto.month),
                createdById: actor.userId,
              },
            });
        await this.audit.record(
          {
            action: "COMMISSION_RATES_SET",
            entity: "commission_rate",
            entityId: row.id,
            actorUserId: actor.userId,
            branchId: branch.id,
            data: {
              month: dto.month,
              userId,
              active: next.active,
              ...ratesView({ ...next, currency: branch.currency }),
              previous: before
                ? { active: before.active, ...ratesView(before) }
                : null,
            },
          },
          tx,
        );
      }
    });
    return this.rates(actor, { branchId: branch.id, month: dto.month }, now);
  }

  // ---------- Shared ----------

  private async branch(actor: StaffContext, branchId: string): Promise<Branch> {
    assertBranch(actor, branchId);
    if (
      !(
        ["commission.own", "commission.read", "commission.manage"] as const
      ).some((code) => hasPermission(actor, code, branchId))
    )
      throw new ForbiddenException("You cannot open the commissions");
    return this.prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: { id: true, name: true, timezone: true, currency: true },
    });
  }

  private can(actor: StaffContext, branchId: string) {
    const manage = hasPermission(actor, "commission.manage", branchId);
    return {
      seeAll: manage || hasPermission(actor, "commission.read", branchId),
      manage,
    };
  }

  /** What earned or took back something in the month, as the payslip holds it or as it would. */
  private async found(
    rows: readonly RateRow[],
    branchId: string,
    month: string,
    userId?: string,
  ): Promise<Found[]> {
    // A branch that never switched commissions on has none.
    if (rows.length === 0) return [];
    const events = await commissionEvents(this.prisma, {
      branchId,
      from: month,
      to: month,
      since: shiftMonth(month, 1 - MONTHS_BACK),
      userIds: userId ? [userId] : undefined,
    });
    return events.flatMap((event) => {
      const commission = event.claimed ?? commissionOf(event, rows);
      return commission ? [{ event, commission }] : [];
    });
  }

  /** Why each person with something waiting has no payslip for it yet. */
  private async waitingFor(
    found: readonly Found[],
    month: string,
  ): Promise<Map<string, NoPayslipReason>> {
    const waiting = new Map<string, string>();
    for (const { event, commission } of found)
      if (event.state === "WAITING")
        waiting.set(event.userId, commission.currency);
    const reasons = new Map<string, NoPayslipReason>();
    if (waiting.size === 0) return reasons;
    const [profiles, periods] = await Promise.all([
      this.prisma.employeeProfile.findMany({
        where: { userId: { in: [...waiting.keys()] } },
        select: { id: true, userId: true },
      }),
      this.prisma.payrollPeriod.findMany({
        where: {
          year: Number(month.slice(0, 4)),
          month: Number(month.slice(5, 7)),
        },
        select: {
          status: true,
          currency: true,
          excluded: true,
          slips: {
            where: { employeeProfile: { userId: { in: [...waiting.keys()] } } },
            select: { employeeProfileId: true },
          },
        },
      }),
    ]);
    for (const [userId, currency] of waiting) {
      const profile = profiles.find((one) => one.userId === userId);
      if (!profile) {
        reasons.set(userId, "NO_EMPLOYEE_FILE");
        continue;
      }
      const paidBy = periods.find((one) =>
        one.slips.some((slip) => slip.employeeProfileId === profile.id),
      );
      if (paidBy) {
        reasons.set(
          userId,
          paidBy.currency !== currency
            ? "OTHER_CURRENCY"
            : paidBy.status === "APPROVED" || paidBy.status === "CLOSED"
              ? "NEXT_PAYSLIP"
              : "NOT_CALCULATED",
        );
        continue;
      }
      const left = periods
        .flatMap(
          (one) =>
            (Array.isArray(one.excluded)
              ? one.excluded
              : []) as unknown as LeftOut[],
        )
        .find((one) => one.employeeProfileId === profile.id);
      reasons.set(userId, left?.reason ?? "NOT_CALCULATED");
    }
    return reasons;
  }

  /** Active staff of the branch whose role sells or trains, by name. */
  private async earnersAt(
    db: Db,
    branchId: string,
  ): Promise<Map<string, string | null>> {
    return new Map(
      (await branchStaff(db, branchId))
        .filter(({ context }) =>
          EARNING.some((code) => hasPermission(context, code, branchId)),
        )
        .map(({ id, name }) => [id, name]),
    );
  }

  private async names(
    ids: readonly string[],
  ): Promise<Map<string, string | null>> {
    if (ids.length === 0) return new Map();
    const people = await this.prisma.user.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, fullName: true, phone: true },
    });
    return new Map(people.map((one) => [one.id, one.fullName ?? one.phone]));
  }
}

/** What payroll keeps about somebody it left out of a month (PayrollExcluded). */
interface LeftOut {
  employeeProfileId: string;
  reason: Extract<
    NoPayslipReason,
    "NO_APPROVED_SALARY" | "NO_SALARY_AMOUNT" | "NOT_MONTHLY" | "OTHER_CURRENCY"
  >;
}

const numberOf = (value: string | null | undefined): Prisma.Decimal | null =>
  value === null || value === undefined ? null : toMoney(value);
const textOf = (value: Prisma.Decimal | null): string | null =>
  value === null ? null : fmt(value);

const ratesView = (
  rates: Rates & { currency: string },
): Omit<CommissionRatesView, "active"> => ({
  subscriptions: textOf(rates.subscriptions),
  renewals: textOf(rates.renewals),
  shop: textOf(rates.shop),
  services: textOf(rates.services),
  sessionAmount: textOf(rates.sessionAmount),
  currency: rates.currency,
});

const rowView = (
  row: RateRow,
): CommissionRatesView & { fromMonth: string } => ({
  active: row.active,
  ...ratesView(row),
  fromMonth: row.fromMonth,
});

/** Nothing is written for somebody who had nothing and gets nothing, nor for a branch that stays off. */
const isNothing = (
  userId: string | null,
  next: Rates & { active: boolean },
): boolean => (userId === null ? !next.active : isBlank(next));

function sameRates(
  row: RateRow,
  next: Rates & { active: boolean },
  currency: string,
): boolean {
  const same = (a: Prisma.Decimal | null, b: Prisma.Decimal | null) =>
    a === null || b === null ? a === b : a.equals(b);
  return (
    row.active === next.active &&
    row.currency === currency &&
    same(row.subscriptions, next.subscriptions) &&
    same(row.renewals, next.renewals) &&
    same(row.shop, next.shop) &&
    same(row.services, next.services) &&
    same(row.sessionAmount, next.sessionAmount)
  );
}

/** One row for each currency, the branch's own first. What was waived is told apart and never added up. */
function totalsOf(
  found: readonly Found[],
  currency: string,
): CommissionTotals[] {
  const sums = new Map<
    string,
    {
      total: Prisma.Decimal;
      kinds: CommissionSums;
      states: Record<CommissionState, Prisma.Decimal>;
    }
  >();
  for (const { event, commission } of found) {
    const sum = sums.get(commission.currency) ?? {
      total: ZERO,
      kinds: noSums(),
      states: { WAITING: ZERO, DRAFT: ZERO, APPROVED: ZERO, WAIVED: ZERO },
    };
    sums.set(commission.currency, sum);
    sum.states[event.state] = sum.states[event.state].plus(commission.amount);
    if (event.state === "WAIVED") continue;
    sum.total = sum.total.plus(commission.amount);
    sum.kinds[event.kind] = sum.kinds[event.kind].plus(commission.amount);
  }
  return [...sums]
    .sort(
      ([a], [b]) =>
        Number(b === currency) - Number(a === currency) || a.localeCompare(b),
    )
    .map(([code, sum]) => ({
      currency: code,
      total: fmt(sum.total),
      kinds: {
        SUBSCRIPTION: fmt(sum.kinds.SUBSCRIPTION),
        RENEWAL: fmt(sum.kinds.RENEWAL),
        SHOP: fmt(sum.kinds.SHOP),
        SERVICE: fmt(sum.kinds.SERVICE),
        SESSION: fmt(sum.kinds.SESSION),
      },
      states: {
        WAITING: fmt(sum.states.WAITING),
        DRAFT: fmt(sum.states.DRAFT),
        APPROVED: fmt(sum.states.APPROVED),
        WAIVED: fmt(sum.states.WAIVED),
      },
    }));
}

const byTotal = (a: CommissionPerson, b: CommissionPerson): number =>
  Number(b.totals[0]?.total ?? 0) - Number(a.totals[0]?.total ?? 0) ||
  (a.user.name ?? "").localeCompare(b.user.name ?? "", "ar");
