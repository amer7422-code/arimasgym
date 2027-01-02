import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type AccountType } from "@prisma/client";
import {
  hasPermission,
  scopedBranchIds,
  type StaffContext,
} from "../auth/staff-scope";
import { addDays, todayIn } from "../common/dates";
import { fmt, ZERO } from "../common/money";
import { pageWindow } from "../common/pagination";
import { ACCOUNTS } from "../finance/ledger.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  accountName,
  accountNames,
  assertDayRange,
  closedUntil,
  dbDay,
  ENTRY_DAY,
  entriesWhere,
  loadBranch,
  peopleNames,
} from "./accounting.common";
import type {
  BalanceSheetQueryDto,
  LedgerQueryDto,
  ListEntriesDto,
  StatementQueryDto,
} from "./accounting.dto";
import type {
  AccountName,
  BalanceSheetResponse,
  CashFlowResponse,
  EntryDetailResponse,
  EntryLink,
  EntryPageResponse,
  EntryResponse,
  IncomeStatementResponse,
  LedgerResponse,
  OverviewCurrency,
  OverviewResponse,
  StatementRow,
  TrialBalanceResponse,
} from "./accounting.response";
import {
  addMonths,
  cashFlowSection,
  firstDay,
  monthOf,
  naturalAmount,
  previousPeriod,
  type CashFlowSection,
} from "./accounting.rules";
import { MonthsService } from "./months.service";

// ACC-02: everything read from the journal. Nothing here is stored: each figure is counted from the posted lines, so a
// statement always agrees with the entries behind it. A day is the branch's own day.

type Named = AccountName & { type: AccountType };
interface BalanceRow {
  currency: string;
  code: string;
  openingDebit: Prisma.Decimal;
  openingCredit: Prisma.Decimal;
  debit: Prisma.Decimal;
  credit: Prisma.Decimal;
}

const ENTRY_TABLES = Prisma.sql`"journal_entries" je INNER JOIN "branches" b ON b."id" = je."branch_id"`;
const TREND_MONTHS = 6;

const sum = <T>(
  rows: readonly T[],
  value: (row: T) => Prisma.Decimal,
): Prisma.Decimal => rows.reduce((total, row) => total.plus(value(row)), ZERO);

function byCurrency<T extends { currency: string }>(
  rows: readonly T[],
): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const row of rows)
    groups.set(row.currency, [...(groups.get(row.currency) ?? []), row]);
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

@Injectable()
export class AccountingReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly months: MonthsService,
  ) {}

  // ---------- Overview ----------

  async overview(
    staff: StaffContext,
    branchId?: string,
    now = new Date(),
  ): Promise<OverviewResponse> {
    const ids = scopedBranchIds(staff, branchId);
    const branches = await this.prisma.branch.findMany({
      where: ids === "all" ? {} : { id: { in: ids } },
      select: { id: true, currency: true, timezone: true, isActive: true },
      orderBy: { createdAt: "asc" },
    });
    const today = todayIn(branches[0]?.timezone ?? "UTC", now);
    const month = monthOf(today);
    const trendMonths = Array.from({ length: TREND_MONTHS }, (_, index) =>
      addMonths(month, index - TREND_MONTHS + 1),
    );
    const [balances, trend, journalsWaiting, monthToClose, closed] =
      await Promise.all([
        this.balances(staff, branchId, firstDay(month), today),
        this.prisma.$queryRaw<
          Array<{
            currency: string;
            month: string;
            type: AccountType;
            debit: Prisma.Decimal;
            credit: Prisma.Decimal;
          }>
        >`
        SELECT je."currency" AS "currency", to_char(${ENTRY_DAY}, 'YYYY-MM') AS "month", la."type"::text AS "type", SUM(jl."debit") AS "debit", SUM(jl."credit") AS "credit"
        FROM ${ENTRY_TABLES} INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id" INNER JOIN "ledger_accounts" la ON la."code" = jl."account_code"
        WHERE ${entriesWhere(staff, branchId, { from: firstDay(trendMonths[0]), to: today })} AND la."type" IN ('REVENUE', 'EXPENSE')
        GROUP BY 1, 2, 3`,
        this.prisma.manualJournal.count({
          where: {
            status: "PENDING",
            ...(ids === "all" ? {} : { branchId: { in: ids } }),
          },
        }),
        branchId
          ? this.months.monthToClose(
              this.prisma,
              await loadBranch(this.prisma, branchId),
              today,
            )
          : Promise.resolve(null),
        branchId ? closedUntil(this.prisma, branchId) : Promise.resolve(null),
      ]);
    const names = await this.names(balances);
    const cashAccounts = await this.prisma.ledgerAccount.findMany({
      where: { isCash: true },
      orderBy: { code: "asc" },
    });
    const currencies = [
      ...new Set([
        ...branches.filter((b) => b.isActive).map((b) => b.currency),
        ...balances.map((row) => row.currency),
      ]),
    ].sort();

    return {
      month,
      today,
      journalsWaiting,
      monthToClose,
      closedUntil: closed,
      currencies: currencies.map((currency): OverviewCurrency => {
        const rows = balances.filter((row) => row.currency === currency);
        const linesOf = (code: string) => rows.filter((row) => row.code === code);
        const balance = (list: BalanceRow[], type: AccountType) =>
          sum(list, (row) =>
            naturalAmount(
              type,
              row.openingDebit.plus(row.debit),
              row.openingCredit.plus(row.credit),
            ),
          );
        const result = (wanted: string) => {
          const of = (type: AccountType) =>
            sum(
              trend.filter(
                (row) =>
                  row.currency === currency &&
                  row.month === wanted &&
                  row.type === type,
              ),
              (row) => naturalAmount(type, row.debit, row.credit),
            );
          const revenue = of("REVENUE");
          const expenses = of("EXPENSE");
          return {
            revenue: fmt(revenue),
            expenses: fmt(expenses),
            net: fmt(revenue.minus(expenses)),
          };
        };
        const cash = cashAccounts
          .map((account) => ({
            account,
            amount: balance(linesOf(account.code), "ASSET"),
            used: linesOf(account.code).length > 0,
          }))
          .filter((row) =>
            row.account.isActive
              ? row.account.isSystem || row.used
              : !row.amount.isZero(),
          );
        return {
          currency,
          month: result(month),
          previousMonth: result(addMonths(month, -1)),
          cash: cash.map((row) => ({
            ...accountName(row.account),
            amount: fmt(row.amount),
          })),
          cashTotal: fmt(sum(cash, (row) => row.amount)),
          receivables: fmt(balance(linesOf(ACCOUNTS.RECEIVABLES), "ASSET")),
          payables: fmt(
            balance(
              rows.filter((row) => names.get(row.code)?.type === "LIABILITY"),
              "LIABILITY",
            ),
          ),
          trend: trendMonths.map((wanted) => ({
            month: wanted,
            ...result(wanted),
          })),
        };
      }),
    };
  }

  // ---------- Entries ----------

  async entries(
    staff: StaffContext,
    dto: ListEntriesDto,
  ): Promise<EntryPageResponse> {
    if (dto.from) dbDay(dto.from);
    if (dto.to) dbDay(dto.to);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const parts = [
      entriesWhere(staff, dto.branchId, { from: dto.from, to: dto.to }),
    ];
    if (dto.source) parts.push(Prisma.sql`je."source_type" = ${dto.source}`);
    if (dto.account)
      parts.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "journal_lines" l WHERE l."entry_id" = je."id" AND l."account_code" = ${dto.account})`,
      );
    if (dto.q)
      parts.push(
        Prisma.sql`(je."memo" ILIKE ${`%${dto.q.replace(/[\\%_]/g, "\\$&")}%`} OR je."source_id" = ${dto.q} OR je."id"::text = ${dto.q.toLowerCase()})`,
      );
    const where = Prisma.join(parts, " AND ");
    const [count, found] = await Promise.all([
      this.prisma.$queryRaw<
        { n: number }[]
      >`SELECT COUNT(*)::int AS n FROM ${ENTRY_TABLES} WHERE ${where}`,
      this.prisma.$queryRaw<
        { id: string }[]
      >`SELECT je."id" FROM ${ENTRY_TABLES} WHERE ${where} ORDER BY je."posted_at" DESC, je."id" LIMIT ${take} OFFSET ${skip}`,
    ]);
    return {
      items: await this.entryViews(found.map((row) => row.id)),
      total: count[0].n,
      page,
      pageSize,
    };
  }

  async entry(staff: StaffContext, id: string): Promise<EntryDetailResponse> {
    const found = await this.prisma.$queryRaw<
      { id: string }[]
    >`SELECT je."id" FROM ${ENTRY_TABLES} WHERE je."id" = ${id}::uuid AND ${entriesWhere(staff, undefined, {})}`;
    if (found.length === 0) throw new NotFoundException("Entry not found");
    const [view] = await this.entryViews([id]);
    const lines = await this.prisma.journalLine.findMany({
      where: { entryId: id },
      include: {
        account: { select: { code: true, name: true, nameAr: true } },
        member: { select: { id: true, fullName: true } },
      },
      orderBy: [{ debit: "desc" }, { credit: "desc" }, { accountCode: "asc" }],
    });
    // A member's name belongs to whoever may open members in that branch.
    const showsMembers = hasPermission(staff, "member.read", view.branchId);
    const member = lines.find((line) => line.member)?.member;
    return {
      ...view,
      lines: lines.map((line) => ({
        id: line.id,
        ...accountName(line.account),
        debit: fmt(line.debit),
        credit: fmt(line.credit),
        member:
          showsMembers && line.member
            ? { id: line.member.id, name: line.member.fullName }
            : null,
      })),
      link: entryLink(
        view.sourceType,
        showsMembers ? (member?.id ?? null) : null,
      ),
    };
  }

  private async entryViews(ids: string[]): Promise<EntryResponse[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.journalEntry.findMany({
      where: { id: { in: ids } },
      include: {
        branch: { select: { name: true, timezone: true } },
        lines: { select: { debit: true } },
        reversedBy: { select: { id: true } },
      },
    });
    const person = await peopleNames(
      this.prisma,
      rows.map((row) => row.createdById),
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id): EntryResponse => {
      const row = byId.get(id)!;
      return {
        id: row.id,
        branchId: row.branchId,
        branchName: row.branch.name,
        day: todayIn(row.branch.timezone, row.postedAt),
        postedAt: row.postedAt.toISOString(),
        sourceType: row.sourceType,
        sourceId: row.sourceId,
        memo: row.memo,
        currency: row.currency,
        total: fmt(sum(row.lines, (line) => line.debit)),
        createdBy: row.createdById ? person(row.createdById) : null,
        reversalOfId: row.reversalOfId,
        reversedById: row.reversedBy?.id ?? null,
      };
    });
  }

  // ---------- General ledger ----------

  async ledger(
    staff: StaffContext,
    dto: LedgerQueryDto,
  ): Promise<LedgerResponse> {
    assertDayRange(dto.from, dto.to);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const account = await this.prisma.ledgerAccount.findUnique({
      where: { code: dto.account },
    });
    if (!account || !account.isPosting)
      throw new NotFoundException("Account not found");
    const everything = entriesWhere(staff, dto.branchId, {});
    const used = await this.prisma.$queryRaw<{ currency: string }[]>`
      SELECT DISTINCT je."currency" FROM ${ENTRY_TABLES} INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id"
      WHERE ${everything} AND jl."account_code" = ${account.code} ORDER BY 1`;
    const currencies = used.map((row) => row.currency);
    const home = dto.branchId
      ? (await loadBranch(this.prisma, dto.branchId)).currency
      : undefined;
    const currency =
      dto.currency ??
      (home && (currencies.length === 0 || currencies.includes(home))
        ? home
        : (currencies[0] ?? home ?? ""));
    const line = Prisma.sql`jl."account_code" = ${account.code} AND je."currency" = ${currency}`;
    const inPeriod = entriesWhere(staff, dto.branchId, {
      from: dto.from,
      to: dto.to,
    });
    const [before, period] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{ debit: Prisma.Decimal; credit: Prisma.Decimal }>
      >`
        SELECT COALESCE(SUM(jl."debit"), 0)::numeric AS "debit", COALESCE(SUM(jl."credit"), 0)::numeric AS "credit"
        FROM ${ENTRY_TABLES} INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id"
        WHERE ${entriesWhere(staff, dto.branchId, { to: addDays(dto.from, -1) })} AND ${line}`,
      this.prisma.$queryRaw<
        Array<{ debit: Prisma.Decimal; credit: Prisma.Decimal; n: number }>
      >`
        SELECT COALESCE(SUM(jl."debit"), 0)::numeric AS "debit", COALESCE(SUM(jl."credit"), 0)::numeric AS "credit", COUNT(*)::int AS n
        FROM ${ENTRY_TABLES} INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id"
        WHERE ${inPeriod} AND ${line}`,
    ]);
    // The running total is counted over the whole period, then one page of it is read.
    const rows = await this.prisma.$queryRaw<
      Array<{
        entryId: string;
        day: string;
        branchName: string;
        sourceType: string;
        memo: string | null;
        debit: Prisma.Decimal;
        credit: Prisma.Decimal;
        runDebit: Prisma.Decimal;
        runCredit: Prisma.Decimal;
      }>
    >`
      SELECT je."id" AS "entryId", ${ENTRY_DAY}::text AS "day", b."name" AS "branchName", je."source_type" AS "sourceType", je."memo" AS "memo", jl."debit", jl."credit",
             SUM(jl."debit") OVER running AS "runDebit", SUM(jl."credit") OVER running AS "runCredit"
      FROM ${ENTRY_TABLES} INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id"
      WHERE ${inPeriod} AND ${line}
      WINDOW running AS (ORDER BY je."posted_at", je."id", jl."id" ROWS UNBOUNDED PRECEDING)
      ORDER BY je."posted_at", je."id", jl."id" LIMIT ${take} OFFSET ${skip}`;
    const opening = naturalAmount(
      account.type,
      before[0].debit,
      before[0].credit,
    );
    return {
      account: { ...accountName(account), type: account.type },
      currency,
      currencies,
      from: dto.from,
      to: dto.to,
      opening: fmt(opening),
      debit: fmt(period[0].debit),
      credit: fmt(period[0].credit),
      closing: fmt(
        opening.plus(
          naturalAmount(account.type, period[0].debit, period[0].credit),
        ),
      ),
      items: rows.map((row) => ({
        entryId: row.entryId,
        day: row.day,
        branchName: row.branchName,
        sourceType: row.sourceType,
        memo: row.memo,
        debit: fmt(row.debit),
        credit: fmt(row.credit),
        balance: fmt(
          opening.plus(
            naturalAmount(account.type, row.runDebit, row.runCredit),
          ),
        ),
      })),
      total: period[0].n,
      page,
      pageSize,
    };
  }

  // ---------- Statements ----------

  async trialBalance(
    staff: StaffContext,
    dto: StatementQueryDto,
  ): Promise<TrialBalanceResponse> {
    assertDayRange(dto.from, dto.to);
    const balances = await this.balances(staff, dto.branchId, dto.from, dto.to);
    const names = await this.names(balances);
    return {
      from: dto.from,
      to: dto.to,
      currencies: byCurrency(balances).map(([currency, list]) => {
        const rows = list
          .map((row) => {
            const opening = sides(row.openingDebit.minus(row.openingCredit));
            const closing = sides(
              row.openingDebit
                .plus(row.debit)
                .minus(row.openingCredit)
                .minus(row.credit),
            );
            return {
              name: names.get(row.code)!,
              opening,
              debit: row.debit,
              credit: row.credit,
              closing,
            };
          })
          .sort((a, b) => a.name.code.localeCompare(b.name.code));
        const totals = {
          openingDebit: sum(rows, (row) => row.opening.debit),
          openingCredit: sum(rows, (row) => row.opening.credit),
          debit: sum(rows, (row) => row.debit),
          credit: sum(rows, (row) => row.credit),
          closingDebit: sum(rows, (row) => row.closing.debit),
          closingCredit: sum(rows, (row) => row.closing.credit),
        };
        return {
          currency,
          rows: rows.map((row) => ({
            ...row.name,
            openingDebit: fmt(row.opening.debit),
            openingCredit: fmt(row.opening.credit),
            debit: fmt(row.debit),
            credit: fmt(row.credit),
            closingDebit: fmt(row.closing.debit),
            closingCredit: fmt(row.closing.credit),
          })),
          totals: {
            openingDebit: fmt(totals.openingDebit),
            openingCredit: fmt(totals.openingCredit),
            debit: fmt(totals.debit),
            credit: fmt(totals.credit),
            closingDebit: fmt(totals.closingDebit),
            closingCredit: fmt(totals.closingCredit),
          },
          balanced:
            totals.debit.equals(totals.credit) &&
            totals.closingDebit.equals(totals.closingCredit),
        };
      }),
    };
  }

  async incomeStatement(
    staff: StaffContext,
    dto: StatementQueryDto,
  ): Promise<IncomeStatementResponse> {
    assertDayRange(dto.from, dto.to);
    const before = previousPeriod(dto.from, dto.to);
    const [current, previous] = await Promise.all([
      this.balances(staff, dto.branchId, dto.from, dto.to),
      this.balances(staff, dto.branchId, before.from, before.to),
    ]);
    const names = await this.names([...current, ...previous]);
    const currencies = [
      ...new Set([...current, ...previous].map((row) => row.currency)),
    ].sort();
    return {
      from: dto.from,
      to: dto.to,
      previousFrom: before.from,
      previousTo: before.to,
      currencies: currencies.map((currency) => {
        const part = (type: AccountType) => {
          const amount = (rows: BalanceRow[], code: string) =>
            sum(
              rows.filter(
                (row) => row.currency === currency && row.code === code,
              ),
              (row) => naturalAmount(type, row.debit, row.credit),
            );
          const rows = [...names.values()]
            .filter((name) => name.type === type)
            .sort((a, b) => a.code.localeCompare(b.code))
            .map((name) => ({
              name,
              amount: amount(current, name.code),
              previous: amount(previous, name.code),
            }))
            .filter((row) => !row.amount.isZero() || !row.previous.isZero());
          return {
            rows: rows.map((row): StatementRow => ({
              code: row.name.code,
              nameAr: row.name.nameAr,
              nameEn: row.name.nameEn,
              amount: fmt(row.amount),
              previous: fmt(row.previous),
            })),
            total: sum(rows, (row) => row.amount),
            previous: sum(rows, (row) => row.previous),
          };
        };
        const revenue = part("REVENUE");
        const expenses = part("EXPENSE");
        return {
          currency,
          revenue: revenue.rows,
          expenses: expenses.rows,
          totals: {
            revenue: fmt(revenue.total),
            expenses: fmt(expenses.total),
            net: fmt(revenue.total.minus(expenses.total)),
          },
          previous: {
            revenue: fmt(revenue.previous),
            expenses: fmt(expenses.previous),
            net: fmt(revenue.previous.minus(expenses.previous)),
          },
        };
      }),
    };
  }

  async balanceSheet(
    staff: StaffContext,
    dto: BalanceSheetQueryDto,
  ): Promise<BalanceSheetResponse> {
    dbDay(dto.asOf);
    const balances = await this.balances(
      staff,
      dto.branchId,
      `${dto.asOf.slice(0, 4)}-01-01`,
      dto.asOf,
    );
    const names = await this.names(balances);
    return {
      asOf: dto.asOf,
      currencies: byCurrency(balances).map(([currency, list]) => {
        const part = (type: AccountType) => {
          const rows = list
            .filter((row) => names.get(row.code)!.type === type)
            .map((row) => ({
              name: names.get(row.code)!,
              amount: naturalAmount(
                type,
                row.openingDebit.plus(row.debit),
                row.openingCredit.plus(row.credit),
              ),
            }))
            .filter((row) => !row.amount.isZero())
            .sort((a, b) => a.name.code.localeCompare(b.name.code));
          return {
            rows: rows.map((row) => ({
              code: row.name.code,
              nameAr: row.name.nameAr,
              nameEn: row.name.nameEn,
              amount: fmt(row.amount),
            })),
            total: sum(rows, (row) => row.amount),
          };
        };
        const results = list.filter((row) =>
          ["REVENUE", "EXPENSE"].includes(names.get(row.code)!.type),
        );
        const earlier = sum(results, (row) =>
          row.openingCredit.minus(row.openingDebit),
        );
        const year = sum(results, (row) => row.credit.minus(row.debit));
        const assets = part("ASSET");
        const liabilities = part("LIABILITY");
        const equity = part("EQUITY");
        const equityTotal = equity.total.plus(earlier).plus(year);
        return {
          currency,
          assets: assets.rows,
          liabilities: liabilities.rows,
          equity: equity.rows,
          earlierResult: fmt(earlier),
          yearResult: fmt(year),
          totals: {
            assets: fmt(assets.total),
            liabilities: fmt(liabilities.total),
            equity: fmt(equityTotal),
          },
          balanced: assets.total.equals(liabilities.total.plus(equityTotal)),
        };
      }),
    };
  }

  // The direct way: what came into and went out of the drawer, cards, bank and wallet, by what stood on the other side of the
  // entry. Moving money between two of them changes nothing here.
  async cashFlow(
    staff: StaffContext,
    dto: StatementQueryDto,
  ): Promise<CashFlowResponse> {
    assertDayRange(dto.from, dto.to);
    const [cash, other] = await Promise.all([
      this.balances(staff, dto.branchId, dto.from, dto.to, true),
      this.prisma.$queryRaw<
        Array<{ currency: string; code: string; amount: Prisma.Decimal }>
      >`
        SELECT je."currency" AS "currency", jl."account_code" AS "code", SUM(jl."credit" - jl."debit") AS "amount"
        FROM ${ENTRY_TABLES} INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id" INNER JOIN "ledger_accounts" la ON la."code" = jl."account_code"
        WHERE ${entriesWhere(staff, dto.branchId, { from: dto.from, to: dto.to })} AND NOT la."is_cash"
          AND EXISTS (SELECT 1 FROM "journal_lines" c INNER JOIN "ledger_accounts" ca ON ca."code" = c."account_code" WHERE c."entry_id" = je."id" AND ca."is_cash")
        GROUP BY 1, 2`,
    ]);
    const names = await accountNames(
      this.prisma,
      other.map((row) => row.code),
    );
    return {
      from: dto.from,
      to: dto.to,
      currencies: byCurrency(cash).map(([currency, list]) => {
        const opening = sum(list, (row) =>
          row.openingDebit.minus(row.openingCredit),
        );
        const net = sum(list, (row) => row.debit.minus(row.credit));
        const part = (section: CashFlowSection) => {
          const rows = other
            .filter((row) => row.currency === currency && !row.amount.isZero())
            .map((row) => ({ name: names.get(row.code)!, amount: row.amount }))
            .filter(
              (row) =>
                cashFlowSection(row.name.type, row.name.code) === section,
            )
            .sort((a, b) => a.name.code.localeCompare(b.name.code));
          return {
            rows: rows.map((row) => ({
              code: row.name.code,
              nameAr: row.name.nameAr,
              nameEn: row.name.nameEn,
              amount: fmt(row.amount),
            })),
            total: sum(rows, (row) => row.amount),
          };
        };
        const operating = part("OPERATING");
        const investing = part("INVESTING");
        const financing = part("FINANCING");
        return {
          currency,
          opening: fmt(opening),
          operating: operating.rows,
          investing: investing.rows,
          financing: financing.rows,
          totals: {
            operating: fmt(operating.total),
            investing: fmt(investing.total),
            financing: fmt(financing.total),
            net: fmt(net),
          },
          closing: fmt(opening.plus(net)),
        };
      }),
    };
  }

  // Each account's lines before the period and inside it.
  private balances(
    staff: StaffContext,
    branchId: string | undefined,
    from: string,
    to: string,
    cashOnly = false,
  ): Promise<BalanceRow[]> {
    const inside = Prisma.sql`${ENTRY_DAY} >= ${from}::date`;
    return this.prisma.$queryRaw<BalanceRow[]>`
      SELECT je."currency" AS "currency", jl."account_code" AS "code",
             COALESCE(SUM(jl."debit") FILTER (WHERE NOT (${inside})), 0)::numeric AS "openingDebit",
             COALESCE(SUM(jl."credit") FILTER (WHERE NOT (${inside})), 0)::numeric AS "openingCredit",
             COALESCE(SUM(jl."debit") FILTER (WHERE ${inside}), 0)::numeric AS "debit",
             COALESCE(SUM(jl."credit") FILTER (WHERE ${inside}), 0)::numeric AS "credit"
      FROM ${ENTRY_TABLES} INNER JOIN "journal_lines" jl ON jl."entry_id" = je."id" INNER JOIN "ledger_accounts" la ON la."code" = jl."account_code"
      WHERE ${entriesWhere(staff, branchId, { to })} ${cashOnly ? Prisma.sql`AND la."is_cash"` : Prisma.empty}
      GROUP BY 1, 2`;
  }

  private async names(
    rows: readonly { code: string }[],
  ): Promise<Map<string, Named>> {
    return accountNames(
      this.prisma,
      rows.map((row) => row.code),
    );
  }
}

// A balance stands on one side of the trial balance.
function sides(net: Prisma.Decimal): {
  debit: Prisma.Decimal;
  credit: Prisma.Decimal;
} {
  return net.isNegative()
    ? { debit: ZERO, credit: net.abs() }
    : { debit: net, credit: ZERO };
}

// Where the document behind an entry is. A sale or a payment is on its member's file; one without a member is on its own page.
export function entryLink(
  sourceType: string,
  memberId: string | null,
): EntryLink | null {
  if (sourceType.startsWith("MANUAL_JOURNAL")) return { kind: "journals" };
  if (sourceType.startsWith("OTHER_INCOME")) return { kind: "income" };
  if (sourceType.startsWith("EXPENSE")) return { kind: "expenses" };
  if (sourceType.startsWith("ASSET") || sourceType.startsWith("DEPRECIATION"))
    return { kind: "assets" };
  if (sourceType.startsWith("BANK_CHARGE")) return { kind: "bank" };
  if (sourceType.startsWith("PAYROLL")) return { kind: "payroll" };
  if (sourceType.startsWith("SALARY_ADVANCE")) return { kind: "advances" };
  if (sourceType === "CASH_OVER_SHORT") return { kind: "cash" };
  if (memberId) return { kind: "member", memberId };
  return ["INVOICE", "CREDIT_NOTE", "PAYMENT", "REFUND"].includes(sourceType)
    ? { kind: "invoices" }
    : null;
}
