import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import type { AccountType, Prisma } from "@prisma/client";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { fromDbDate, toDbDate, todayIn } from "../common/dates";
import { fmt, ZERO } from "../common/money";
import { APP_ENV } from "../config/env.module";
import type { AppEnv } from "../config/env";
import { FinancialPeriodService } from "../finance/financial-period.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  ENTRY_DAY,
  loadAccountingSettings,
  loadBranch,
  peopleNames,
  type BranchFacts,
  type Db,
} from "./accounting.common";
import type {
  CloseMonthDto,
  MonthsQueryDto,
  ReopenMonthDto,
} from "./accounting.dto";
import type {
  MonthResponse,
  MonthsResponse,
  MonthState,
} from "./accounting.response";
import {
  addMonths,
  closesByItself,
  firstDay,
  lastDay,
  monthOf,
  naturalAmount,
  nextMonthToClose,
} from "./accounting.rules";

// ACC-02: closing a month of a branch, so that what was reported of it never changes again.
//   * Months close in order, once they are over and no journal dated in them waits for approval.
//   * Only a closed month refuses entries. A branch that closes nothing works as it always did, and sales, which count the
//     moment they happen, never meet a closed month: the month that runs cannot be closed.
//   * The latest closed month can be opened again with a reason. It then waits for a person to close it.
//   * With autoCloseMonth on, the app closes each month closeAfterDays days after it ends.
// The months are rows of financial_periods, written only by FinancialPeriodService.

const SWEEP_MS = 60 * 60_000;
const MAX_MONTHS_AT_ONCE = 24;
const AUTOMATIC_NOTE = "أغلقه التطبيق تلقائياً حسب إعدادات الفرع";

@Injectable()
export class MonthsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MonthsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly periods: FinancialPeriodService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.databaseConfigured) return;
    const sweep = () =>
      this.closeDue().catch((error: Error) =>
        this.logger.warn(`month closing sweep failed: ${error.message}`),
      );
    void sweep();
    this.timer = setInterval(sweep, SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async list(
    actor: StaffContext,
    dto: MonthsQueryDto,
    now = new Date(),
  ): Promise<MonthsResponse> {
    assertBranch(actor, dto.branchId);
    const branch = await loadBranch(this.prisma, dto.branchId);
    const today = todayIn(branch.timezone, now);
    const year = dto.year ?? Number(today.slice(0, 4));
    const first = `${year}-01-01`;
    const last = `${year}-12-31`;
    const [settings, periods, waiting, entries, results, monthToClose, latest] =
      await Promise.all([
        loadAccountingSettings(this.prisma, branch.id),
        this.prisma.financialPeriod.findMany({
          where: {
            branchId: branch.id,
            startsOn: { lte: toDbDate(last) },
            endsOn: { gte: toDbDate(first) },
          },
        }),
        this.prisma.manualJournal.findMany({
          where: {
            branchId: branch.id,
            status: "PENDING",
            entryDate: { gte: toDbDate(first), lte: toDbDate(last) },
          },
          select: { entryDate: true },
        }),
        this.prisma.$queryRaw<Array<{ month: string; n: number }>>`
        SELECT to_char(${ENTRY_DAY}, 'YYYY-MM') AS "month", COUNT(*)::int AS n
        FROM "journal_entries" je INNER JOIN "branches" b ON b."id" = je."branch_id"
        WHERE je."branch_id" = ${branch.id}::uuid AND ${ENTRY_DAY} BETWEEN ${first}::date AND ${last}::date GROUP BY 1`,
        this.prisma.$queryRaw<
          Array<{
            month: string;
            currency: string;
            type: AccountType;
            debit: Prisma.Decimal;
            credit: Prisma.Decimal;
          }>
        >`
        SELECT to_char(${ENTRY_DAY}, 'YYYY-MM') AS "month", je."currency" AS "currency", la."type"::text AS "type", SUM(jl."debit") AS "debit", SUM(jl."credit") AS "credit"
        FROM "journal_entries" je INNER JOIN "branches" b ON b."id" = je."branch_id"
          INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id" INNER JOIN "ledger_accounts" la ON la."code" = jl."account_code"
        WHERE je."branch_id" = ${branch.id}::uuid AND ${ENTRY_DAY} BETWEEN ${first}::date AND ${last}::date AND la."type" IN ('REVENUE', 'EXPENSE')
        GROUP BY 1, 2, 3`,
        this.monthToClose(this.prisma, branch, today),
        this.prisma.financialPeriod.findFirst({
          where: { branchId: branch.id, status: "CLOSED" },
          orderBy: [{ startsOn: "desc" }, { createdAt: "desc" }],
          select: { id: true },
        }),
      ]);
    const person = await peopleNames(
      this.prisma,
      periods.map((period) => period.closedById),
    );
    const closes = hasPermission(actor, "accounting.month.close", branch.id);
    const reopens = hasPermission(actor, "accounting.month.reopen", branch.id);

    const months = Array.from({ length: 12 }, (_, index): MonthResponse => {
      const month = `${year}-${String(index + 1).padStart(2, "0")}`;
      const touching = periods.filter(
        (period) =>
          fromDbDate(period.startsOn) <= lastDay(month) &&
          fromDbDate(period.endsOn) >= firstDay(month),
      );
      const own = touching.find(
        (period) =>
          fromDbDate(period.startsOn) === firstDay(month) &&
          fromDbDate(period.endsOn) === lastDay(month),
      );
      const state = monthState(
        month,
        monthOf(today),
        own?.status === "CLOSED",
        touching.length > 0 && !own,
      );
      const waitingHere = waiting.filter(
        (journal) => monthOf(fromDbDate(journal.entryDate)) === month,
      ).length;
      const closed = own && state === "CLOSED" ? own : null;
      return {
        month,
        state,
        entries: entries.find((row) => row.month === month)?.n ?? 0,
        journalsWaiting: waitingHere,
        results: [
          ...new Set(
            results
              .filter((row) => row.month === month)
              .map((row) => row.currency),
          ),
        ]
          .sort()
          .map((currency) => {
            const amount = (type: AccountType) =>
              results
                .filter(
                  (row) =>
                    row.month === month &&
                    row.currency === currency &&
                    row.type === type,
                )
                .reduce(
                  (total, row) =>
                    total.plus(naturalAmount(type, row.debit, row.credit)),
                  ZERO,
                );
            const revenue = amount("REVENUE");
            const expenses = amount("EXPENSE");
            return {
              currency,
              revenue: fmt(revenue),
              expenses: fmt(expenses),
              net: fmt(revenue.minus(expenses)),
            };
          }),
        closedAt: closed?.closedAt?.toISOString() ?? null,
        closedBy: closed?.closedById ? person(closed.closedById) : null,
        automatic: closed?.isAutomated ?? false,
        note: closed && !closed.isAutomated ? closed.closeReason : null,
        reopenedAt: closed ? null : (own?.reopenedAt?.toISOString() ?? null),
        reopenReason: closed ? null : (own?.reopenReason ?? null),
        actions: {
          close:
            closes &&
            month === monthToClose &&
            waitingHere === 0 &&
            state === "OPEN",
          reopen: reopens && closed !== null && closed.id === latest?.id,
        },
      };
    });
    return {
      branchId: branch.id,
      branchName: branch.name,
      year,
      months,
      monthToClose,
      autoCloseMonth: settings.autoCloseMonth,
      closeAfterDays: settings.closeAfterDays,
    };
  }

  async close(
    actor: StaffContext,
    dto: CloseMonthDto,
    now = new Date(),
  ): Promise<MonthsResponse> {
    assertBranch(actor, dto.branchId);
    const branch = await loadBranch(this.prisma, dto.branchId);
    await this.closeMonth(
      branch,
      dto.month,
      todayIn(branch.timezone, now),
      actor.userId,
      dto.note || `إغلاق شهر ${dto.month}`,
    );
    return this.list(
      actor,
      { branchId: branch.id, year: Number(dto.month.slice(0, 4)) },
      now,
    );
  }

  async reopen(
    actor: StaffContext,
    dto: ReopenMonthDto,
    now = new Date(),
  ): Promise<MonthsResponse> {
    assertBranch(actor, dto.branchId);
    const period = await this.prisma.financialPeriod.findFirst({
      where: {
        branchId: dto.branchId,
        startsOn: toDbDate(firstDay(dto.month)),
        endsOn: toDbDate(lastDay(dto.month)),
      },
      select: { id: true },
    });
    if (!period) throw new ConflictException("This month is not closed");
    await this.periods.reopen(actor, period.id, { reason: dto.reason });
    return this.list(
      actor,
      { branchId: dto.branchId, year: Number(dto.month.slice(0, 4)) },
      now,
    );
  }

  // The next month of a branch that may be closed: the first one with no closed month of its own since its first entry.
  async monthToClose(
    db: Db,
    branch: Pick<BranchFacts, "id">,
    today: string,
  ): Promise<string | null> {
    const [first, closed] = await Promise.all([
      db.$queryRaw<Array<{ month: string | null }>>`
        SELECT to_char(MIN(${ENTRY_DAY}), 'YYYY-MM') AS "month" FROM "journal_entries" je INNER JOIN "branches" b ON b."id" = je."branch_id" WHERE je."branch_id" = ${branch.id}::uuid`,
      db.financialPeriod.findMany({
        where: { branchId: branch.id, status: "CLOSED" },
        select: { startsOn: true, endsOn: true },
      }),
    ]);
    return nextMonthToClose({
      firstEntryMonth: first[0]?.month ?? null,
      closedMonths: coveredMonths(closed),
      currentMonth: monthOf(today),
    });
  }

  // Closes what the branches' settings say is due. Returns how many months it closed.
  async closeDue(now = new Date()): Promise<number> {
    const due = await this.prisma.accountingSettings.findMany({
      where: { autoCloseMonth: true, branch: { isActive: true } },
      select: { branchId: true, closeAfterDays: true },
    });
    let closed = 0;
    for (const { branchId, closeAfterDays } of due) {
      const branch = await loadBranch(this.prisma, branchId);
      const today = todayIn(branch.timezone, now);
      for (let turn = 0; turn < MAX_MONTHS_AT_ONCE; turn += 1) {
        const month = await this.monthToClose(this.prisma, branch, today);
        if (
          !month ||
          !closesByItself(month, today, closeAfterDays) ||
          (await this.heldOpen(branchId, month))
        )
          break;
        try {
          await this.closeMonth(branch, month, today, null, AUTOMATIC_NOTE);
          closed += 1;
        } catch (error) {
          // Another server closed it first, or a journal came in between: the next hour looks again.
          if (!(error instanceof ConflictException)) throw error;
          break;
        }
      }
    }
    return closed;
  }

  // A month a person opened again, one with a journal that waits, or one a period of other dates is in, is left to people.
  private async heldOpen(branchId: string, month: string): Promise<boolean> {
    const range = {
      gte: toDbDate(firstDay(month)),
      lte: toDbDate(lastDay(month)),
    };
    const [waiting, periods] = await Promise.all([
      this.prisma.manualJournal.count({
        where: { branchId, status: "PENDING", entryDate: range },
      }),
      this.prisma.financialPeriod.count({
        where: {
          branchId,
          startsOn: { lte: range.lte },
          endsOn: { gte: range.gte },
        },
      }),
    ]);
    return waiting > 0 || periods > 0;
  }

  private async closeMonth(
    branch: BranchFacts,
    month: string,
    today: string,
    closedById: string | null,
    reason: string,
  ): Promise<void> {
    if (month >= monthOf(today))
      throw new ConflictException("A month closes once it is over");
    await this.periods.closeRange({
      branchId: branch.id,
      name: month,
      startsOn: firstDay(month),
      endsOn: lastDay(month),
      closedById,
      reason,
      check: async (tx) => {
        const next = await this.monthToClose(tx, branch, today);
        if (next !== month)
          throw new ConflictException(
            next && next < month
              ? `Close ${next} first: months close in order`
              : "This month has nothing to close",
          );
        const waiting = await tx.manualJournal.count({
          where: {
            branchId: branch.id,
            status: "PENDING",
            entryDate: {
              gte: toDbDate(firstDay(month)),
              lte: toDbDate(lastDay(month)),
            },
          },
        });
        if (waiting > 0)
          throw new ConflictException(
            "A journal of this month still waits for approval",
          );
      },
    });
  }
}

export function monthState(
  month: string,
  current: string,
  closed: boolean,
  other: boolean,
): MonthState {
  if (closed) return "CLOSED";
  if (other) return "OTHER";
  if (month > current) return "FUTURE";
  return month === current ? "CURRENT" : "OPEN";
}

// The months that lie wholly inside a closed period; one period may hold several.
export function coveredMonths(
  periods: ReadonlyArray<{ startsOn: Date; endsOn: Date }>,
): Set<string> {
  const months = new Set<string>();
  for (const period of periods) {
    const ends = fromDbDate(period.endsOn);
    for (
      let month = monthOf(fromDbDate(period.startsOn));
      month <= monthOf(ends);
      month = addMonths(month, 1)
    ) {
      if (
        firstDay(month) >= fromDbDate(period.startsOn) &&
        lastDay(month) <= ends
      )
        months.add(month);
    }
  }
  return months;
}
