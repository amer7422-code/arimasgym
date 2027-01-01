import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasPermission, scopedBranchIds, type StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, isDateString, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { fmt, ZERO } from '../common/money';
import { ACCOUNTS } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { SOLD_BY } from './seller-sales';
import type { CurrencyCollectionSummary, DebtorReportRow, ExpiringSubscriptionReportRow, MonthlyCurrencySummary, MonthlyReportBranch, MonthlyReportResponse, MonthlySalesSeller, ReportSummaryBranch, ReportSummaryResponse, ReportSummaryTotal, TrialBalanceReportRow } from './reports.response';


// Branch reports and the whole-gym report come from the same queries over the
// same tables, so the sum of the branch reports always equals the total.
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private async branches(staff: StaffContext, branchId?: string) {
    const ids = scopedBranchIds(staff, branchId);
    return this.prisma.branch.findMany({
      where: ids === 'all' ? {} : { id: { in: ids } },
      select: { id: true, code: true, name: true, currency: true, timezone: true },
      orderBy: { code: 'asc' },
    });
  }

  // from/to are inclusive calendar dates; timestamps are compared in UTC
  // with a margin and then the branch-local day is applied per branch.
  async summary(staff: StaffContext, from: string, to: string, branchId?: string): Promise<ReportSummaryResponse> {
    if (!isDateString(from) || !isDateString(to) || from > to) throw new BadRequestException('from/to must be dates with from <= to');
    const branches = await this.branches(staff, branchId);
    const rows: ReportSummaryBranch[] = [];
    for (const b of branches) {
      const offsetStart = localMidnightUtc(from, b.timezone);
      const offsetEnd = localMidnightUtc(addDays(to, 1), b.timezone);
      const range = { gte: offsetStart, lt: offsetEnd };

      // REP-BR-01: every revenue account (subscriptions, shop, services), so this figure is the one the monthly statistics
      // and the dashboard's revenue card show for the same days.
      const [revenueRows, collections, decisions, newMembers, newSubs] = await Promise.all([
        this.prisma.$queryRaw<Array<{ currency: string; amount: Prisma.Decimal }>>`
          SELECT je."currency" AS "currency",
                 COALESCE(SUM(jl."credit" - jl."debit"), 0)::numeric AS "amount"
          FROM "journal_lines" jl
          INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
          INNER JOIN "ledger_accounts" la ON la."code" = jl."account_code"
          WHERE la."type" = 'REVENUE'
            AND je."branch_id" = ${b.id}::uuid
            AND je."posted_at" >= ${offsetStart}
            AND je."posted_at" < ${offsetEnd}
          GROUP BY je."currency"
          ORDER BY je."currency"
        `,
        this.prisma.payment.groupBy({
          by: ['kind', 'method', 'currency'],
          where: { branchId: b.id, paidAt: range },
          _sum: { amount: true },
        }),
        this.prisma.accessDecision.groupBy({ by: ['result'], where: { branchId: b.id, decidedAt: range }, _count: { _all: true } }),
        this.prisma.member.count({ where: { homeBranchId: b.id, createdAt: range } }),
        this.prisma.subscription.count({ where: { soldAtBranchId: b.id, createdAt: range } }),
      ]);

      const revenueByCurrency: Record<string, string> = {};
      for (const row of revenueRows) revenueByCurrency[row.currency] = fmt(row.amount);

      const collectionBuckets: Record<string, { net: Prisma.Decimal; byMethod: Record<string, Prisma.Decimal> }> = {};
      for (const c of collections) {
        const bucket = collectionBuckets[c.currency] ??= { net: ZERO, byMethod: {} };
        const amount = c._sum.amount ?? ZERO;
        const signed = c.kind === 'REFUND' ? amount.negated() : amount;
        bucket.byMethod[c.method] = (bucket.byMethod[c.method] ?? ZERO).plus(signed);
        bucket.net = bucket.net.plus(signed);
      }
      const collectionsByCurrency: Record<string, CurrencyCollectionSummary> = Object.fromEntries(
        Object.entries(collectionBuckets).map(([currency, bucket]) => [
          currency,
          { net: fmt(bucket.net), byMethod: Object.fromEntries(Object.entries(bucket.byMethod).map(([method, amount]) => [method, fmt(amount)])) },
        ]),
      );
      const homeCollections = collectionBuckets[b.currency] ?? { net: ZERO, byMethod: {} };
      rows.push({
        branch: { id: b.id, code: b.code, name: b.name, currency: b.currency },
        revenueCurrency: b.currency,
        revenue: revenueByCurrency[b.currency] ?? fmt(ZERO),
        revenueByCurrency,
        collectionsCurrency: b.currency,
        collectionsNet: fmt(homeCollections.net),
        collectionsByMethod: Object.fromEntries(Object.entries(homeCollections.byMethod).map(([method, amount]) => [method, fmt(amount)])),
        collectionsByCurrency,
        checkInsAllowed: decisions.find((d) => d.result === 'ALLOWED')?._count._all ?? 0,
        checkInsDenied: decisions.find((d) => d.result === 'DENIED')?._count._all ?? 0,
        newMembers,
        newSubscriptions: newSubs,
      });
    }
    const currencies = [...new Set(rows.map((r) => r.branch.currency))];
    const revenueByCurrency: Record<string, Prisma.Decimal> = {};
    const collectionsByCurrency: Record<string, { net: Prisma.Decimal; byMethod: Record<string, Prisma.Decimal> }> = {};
    for (const row of rows) {
      for (const [currency, amount] of Object.entries(row.revenueByCurrency)) {
        revenueByCurrency[currency] = (revenueByCurrency[currency] ?? ZERO).plus(amount);
      }
      for (const [currency, bucket] of Object.entries(row.collectionsByCurrency)) {
        const totalBucket = collectionsByCurrency[currency] ??= { net: ZERO, byMethod: {} };
        totalBucket.net = totalBucket.net.plus(bucket.net);
        for (const [method, amount] of Object.entries(bucket.byMethod)) {
          totalBucket.byMethod[method] = (totalBucket.byMethod[method] ?? ZERO).plus(amount);
        }
      }
    }
    const revenueTotals = Object.fromEntries(Object.entries(revenueByCurrency).map(([currency, amount]) => [currency, fmt(amount)]));
    const collectionTotals: Record<string, CurrencyCollectionSummary> = Object.fromEntries(Object.entries(collectionsByCurrency).map(([currency, bucket]) => [
      currency,
      { net: fmt(bucket.net), byMethod: Object.fromEntries(Object.entries(bucket.byMethod).map(([method, amount]) => [method, fmt(amount)])) },
    ]));
    const total: ReportSummaryTotal | null =
      currencies.length === 1
        ? {
            currency: currencies[0]!,
            revenue: fmt(rows.reduce((s, r) => s.plus(r.revenue), ZERO)),
            revenueByCurrency: revenueTotals,
            collectionsNet: fmt(rows.reduce((s, r) => s.plus(r.collectionsNet), ZERO)),
            collectionsByCurrency: collectionTotals,
            checkInsAllowed: rows.reduce((s, r) => s + r.checkInsAllowed, 0),
            checkInsDenied: rows.reduce((s, r) => s + r.checkInsDenied, 0),
            newMembers: rows.reduce((s, r) => s + r.newMembers, 0),
            newSubscriptions: rows.reduce((s, r) => s + r.newSubscriptions, 0),
          }
        : null; // legacy scalar totals are withheld when branch home currencies differ
    return { from, to, branches: rows, total };
  }

  // Monthly figures are a live read model over posted journal lines, issued sales invoices, and payments.
  // They do not close, lock, or snapshot a financial period.
  async monthly(staff: StaffContext, month: string, branchId?: string, requestedSalesView?: 'own' | 'all'): Promise<MonthlyReportResponse> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('month must use YYYY-MM');
    const [year, monthNumber] = month.split('-').map(Number);
    const from = `${month}-01`;
    const toDate = new Date(Date.UTC(year!, monthNumber!, 1));
    const to = `${toDate.getUTCFullYear()}-${String(toDate.getUTCMonth() + 1).padStart(2, '0')}-01`;
    const branches = await this.branches(staff, branchId);
    const result: MonthlyReportBranch[] = [];
    // SUB-TRANSFER-01: transfer fees show in the sales report only when the subscription settings say so.
    const feeSettings = await this.prisma.subscriptionSettings.findUnique({ where: { id: 1 }, select: { transferFeeInSalesTotal: true, transferFeeBySeller: true } });
    const feesInTotal = feeSettings?.transferFeeInSalesTotal ?? false;
    const feesBySeller = feeSettings?.transferFeeBySeller ?? false;
    for (const b of branches) {
      const start = localMidnightUtc(from, b.timezone);
      const end = localMidnightUtc(to, b.timezone);
      const canOwnSales = hasPermission(staff, 'report.sales.own', b.id);
      const canSeeAllSales = hasPermission(staff, 'report.sales.all', b.id);
      const salesView: 'own' | 'all' | null = canOwnSales && canSeeAllSales
        ? (requestedSalesView ?? 'all')
        : canSeeAllSales ? 'all' : canOwnSales ? 'own' : null;
      const [ledgerRows, paymentRows, sellerRows] = await Promise.all([
        this.prisma.$queryRaw<Array<{ currency: string; type: string; amount: Prisma.Decimal }>>`
          SELECT je."currency" AS "currency", la."type"::text AS "type",
                 COALESCE(SUM(CASE WHEN la."type" = 'REVENUE' THEN jl."credit" - jl."debit"
                                   WHEN la."type" = 'EXPENSE' THEN jl."debit" - jl."credit"
                                   ELSE 0 END), 0)::numeric AS "amount"
          FROM "journal_lines" jl
          INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
          INNER JOIN "ledger_accounts" la ON la."code" = jl."account_code"
          WHERE je."branch_id" = ${b.id}::uuid
            AND je."posted_at" >= ${start} AND je."posted_at" < ${end}
            AND la."type" IN ('REVENUE', 'EXPENSE')
          GROUP BY je."currency", la."type"
          ORDER BY je."currency", la."type"
        `,
        this.prisma.payment.groupBy({
          by: ['kind', 'currency'],
          where: { branchId: b.id, paidAt: { gte: start, lt: end } },
          _sum: { amount: true },
        }),
        salesView
          ? this.prisma.$queryRaw<Array<{ currency: string; sellerId: string | null; sellerName: string | null; amount: Prisma.Decimal; salesCount: number }>>`
              SELECT i."currency" AS "currency",
                     sold_by."user_id" AS "sellerId",
                     u."full_name" AS "sellerName",
                     COALESCE(SUM(il."line_total"), 0)::numeric AS "amount",
                     COUNT(DISTINCT i."id")::int AS "salesCount"
              FROM "invoices" i
              INNER JOIN "invoice_lines" il ON il."invoice_id" = i."id"
              INNER JOIN "subscriptions" s ON s."id" = il."subscription_id"
              ${SOLD_BY}
              LEFT JOIN "users" u ON u."id" = sold_by."user_id"
              WHERE i."branch_id" = ${b.id}::uuid
                AND i."issue_date" >= ${new Date(`${from}T00:00:00.000Z`)}
                AND i."issue_date" < ${new Date(`${to}T00:00:00.000Z`)}
                AND i."source" = 'SUBSCRIPTION_SALE'
                ${salesView === 'own' ? Prisma.sql`AND sold_by."user_id" = ${staff.userId}::uuid` : Prisma.empty}
              GROUP BY i."currency", sold_by."user_id", u."full_name"
              ORDER BY i."currency", u."full_name"
            `
          : Promise.resolve([]),
      ]);
      const feeRows = salesView && (feesInTotal || feesBySeller)
        ? await this.prisma.$queryRaw<Array<{ currency: string; sellerId: string | null; sellerName: string | null; amount: Prisma.Decimal; count: number }>>`
            SELECT t."currency" AS "currency",
                   t."credited_seller_id" AS "sellerId",
                   u."full_name" AS "sellerName",
                   COALESCE(SUM(t."fee"), 0)::numeric AS "amount",
                   COUNT(*)::int AS "count"
            FROM "subscription_transfers" t
            LEFT JOIN "users" u ON u."id" = t."credited_seller_id"
            WHERE t."branch_id" = ${b.id}::uuid
              AND t."created_at" >= ${start} AND t."created_at" < ${end}
              AND t."fee" > 0
              ${salesView === 'own' ? Prisma.sql`AND t."credited_seller_id" = ${staff.userId}::uuid` : Prisma.empty}
            GROUP BY t."currency", t."credited_seller_id", u."full_name"
            ORDER BY t."currency", u."full_name"
          `
        : [];
      const currencies = new Set<string>([b.currency, ...ledgerRows.map((r) => r.currency), ...paymentRows.map((r) => r.currency), ...sellerRows.map((r) => r.currency), ...feeRows.map((r) => r.currency)]);
      const byCurrency: Record<string, MonthlyCurrencySummary> = {};
      for (const currency of currencies) {
        const revenue = ledgerRows.filter((r) => r.currency === currency && r.type === 'REVENUE').reduce((s, r) => s.plus(r.amount), ZERO);
        const expenses = ledgerRows.filter((r) => r.currency === currency && r.type === 'EXPENSE').reduce((s, r) => s.plus(r.amount), ZERO);
        const fees = feeRows.filter((r) => r.currency === currency).reduce((s, r) => s.plus(r.amount), ZERO);
        const sales = sellerRows.filter((r) => r.currency === currency).reduce((s, r) => s.plus(r.amount), ZERO).plus(feesInTotal ? fees : ZERO);
        const salesCount = sellerRows.filter((r) => r.currency === currency).reduce((s, r) => s + r.salesCount, 0);
        const payments = paymentRows.filter((r) => r.currency === currency && r.kind === 'PAYMENT').reduce((s, r) => s.plus(r._sum.amount ?? ZERO), ZERO);
        const refunds = paymentRows.filter((r) => r.currency === currency && r.kind === 'REFUND').reduce((s, r) => s.plus(r._sum.amount ?? ZERO), ZERO);
        byCurrency[currency] = {
          revenue: fmt(revenue), expenses: fmt(expenses), net: fmt(revenue.minus(expenses)),
          ...(salesView ? { sales: fmt(sales), salesCount } : {}),
          ...(salesView && feesInTotal ? { transferFees: fmt(fees) } : {}),
          payments: fmt(payments), refunds: fmt(refunds), collectionsNet: fmt(payments.minus(refunds)),
        };
      }
      // A seller who only earned transfer fees this month still gets a row.
      const sellerList = sellerRows.map((row) => ({
        sellerId: row.sellerId, sellerName: row.sellerName, currency: row.currency,
        sales: fmt(row.amount), salesCount: row.salesCount,
      })) as MonthlySalesSeller[];
      if (feesBySeller) {
        for (const fee of feeRows) {
          const row = sellerList.find((s) => s.sellerId === fee.sellerId && s.currency === fee.currency);
          if (row) row.transferFees = fmt(fee.amount);
          else sellerList.push({ sellerId: fee.sellerId, sellerName: fee.sellerName, currency: fee.currency, sales: '0.00', salesCount: 0, transferFees: fmt(fee.amount) });
        }
      }
      result.push({
        branch: { id: b.id, code: b.code, name: b.name, currency: b.currency },
        byCurrency,
        ...(salesView ? {
          salesView,
          salesBySeller: sellerList,
        } : {}),
      });
    }
    const totalByCurrency: Record<string, MonthlyCurrencySummary> = {};
    const commonSalesView = result.length > 0 && result.every((row) => row.salesView === result[0]?.salesView)
      ? result[0]?.salesView
      : undefined;
    for (const row of result) for (const [currency, value] of Object.entries(row.byCurrency)) {
      const current = totalByCurrency[currency] ??= {
        revenue: '0.00', expenses: '0.00', net: '0.00',
        ...(commonSalesView ? { sales: '0.00', salesCount: 0 } : {}),
        payments: '0.00', refunds: '0.00', collectionsNet: '0.00',
      };
      const add = (a: string, b: string) => new Prisma.Decimal(a).plus(b);
      const revenue = add(current.revenue, value.revenue);
      const expenses = add(current.expenses, value.expenses);
      const payments = add(current.payments, value.payments);
      const refunds = add(current.refunds, value.refunds);
      totalByCurrency[currency] = {
        revenue: fmt(revenue), expenses: fmt(expenses), net: fmt(revenue.minus(expenses)),
        ...(commonSalesView && current.sales !== undefined && value.sales !== undefined
          ? { sales: fmt(add(current.sales, value.sales)), salesCount: (current.salesCount ?? 0) + (value.salesCount ?? 0) }
          : {}),
        ...(commonSalesView && (current.transferFees !== undefined || value.transferFees !== undefined)
          ? { transferFees: fmt(add(current.transferFees ?? '0.00', value.transferFees ?? '0.00')) }
          : {}),
        payments: fmt(payments), refunds: fmt(refunds), collectionsNet: fmt(payments.minus(refunds)),
      };
    }
    const salesViewOptions = result.length > 0 && result.every((row) => {
      const branch = branches.find((candidate) => candidate.id === row.branch.id);
      return branch && hasPermission(staff, 'report.sales.own', branch.id) && hasPermission(staff, 'report.sales.all', branch.id);
    }) ? (['all', 'own'] as Array<'own' | 'all'>) : undefined;
    return { month, branches: result, totalByCurrency, ...(salesViewOptions ? { salesViewOptions } : {}) };
  }

  async expiring(staff: StaffContext, days: number, branchId?: string): Promise<ExpiringSubscriptionReportRow[]> {
    const branches = await this.branches(staff, branchId);
    const result: ExpiringSubscriptionReportRow[] = [];
    for (const b of branches) {
      const today = todayIn(b.timezone);
      const subs = await this.prisma.subscription.findMany({
        where: {
          member: { homeBranchId: b.id },
          status: { not: 'CANCELLED' },
          endDate: { gte: toDbDate(today), lte: toDbDate(addDays(today, days)) },
        },
        include: { member: { select: { id: true, memberNo: true, fullName: true, phone: true } }, plan: { select: { name: true } } },
        orderBy: { endDate: 'asc' },
      });
      for (const s of subs) {
        result.push({ branch: b.code, member: s.member, plan: s.plan.name, endDate: fromDbDate(s.endDate), remainingSessions: s.remainingSessions });
      }
    }
    return result;
  }

  // Members of the branches in scope whose receivable balance is above zero.
  async debtors(staff: StaffContext, branchId?: string): Promise<DebtorReportRow[]> {
    const branches = await this.branches(staff, branchId);
    if (branches.length === 0) return [];
    const rows = await this.prisma.$queryRaw<{ member_id: string; currency: string; balance: Prisma.Decimal }[]>`
      SELECT l."member_id", e."currency", SUM(l."debit" - l."credit") AS balance
      FROM "journal_lines" l
      JOIN "journal_entries" e ON e."id" = l."entry_id"
      JOIN "members" m ON m."id" = l."member_id"
      WHERE l."account_code" = ${ACCOUNTS.RECEIVABLES}
        AND m."home_branch_id" IN (${Prisma.join(branches.map((b) => Prisma.sql`${b.id}::uuid`))})
        AND e."branch_id" IN (${Prisma.join(branches.map((b) => Prisma.sql`${b.id}::uuid`))})
      GROUP BY l."member_id", e."currency"
      HAVING SUM(l."debit" - l."credit") > 0
      ORDER BY balance DESC LIMIT 500`;
    const members = await this.prisma.member.findMany({
      where: { id: { in: rows.map((r) => r.member_id) } },
      select: { id: true, memberNo: true, fullName: true, phone: true, homeBranch: { select: { code: true } } },
    });
    const byId = new Map(members.map((m) => [m.id, m]));
    return rows.map((r) => ({ member: byId.get(r.member_id) ?? null, currency: r.currency, balance: fmt(new Prisma.Decimal(r.balance)) }));
  }

  // Trial balance per branch: total debits and credits per account. Must net to zero.
  async trialBalance(staff: StaffContext, branchId?: string): Promise<TrialBalanceReportRow[]> {
    const branches = await this.branches(staff, branchId);
    const out: TrialBalanceReportRow[] = [];
    for (const b of branches) {
      // Currency belongs to the journal entry, not the branch. Never aggregate
      // amounts across currencies, even when the branch has a single home currency.
      const sums = await this.prisma.$queryRaw<Array<{
        accountCode: string;
        currency: string;
        debit: Prisma.Decimal;
        credit: Prisma.Decimal;
      }>>`
        SELECT jl."account_code" AS "accountCode",
               je."currency" AS "currency",
               COALESCE(SUM(jl."debit"), 0)::numeric AS "debit",
               COALESCE(SUM(jl."credit"), 0)::numeric AS "credit"
        FROM "journal_lines" jl
        INNER JOIN "journal_entries" je ON je."id" = jl."entry_id"
        WHERE je."branch_id" = ${b.id}::uuid
        GROUP BY jl."account_code", je."currency"
        ORDER BY je."currency", jl."account_code"
      `;
      const currencies = [...new Set([b.currency, ...sums.map((row) => row.currency)])].sort();
      for (const currency of currencies) {
        const currencySums = sums.filter((row) => row.currency === currency);
        const lines = currencySums.map((row) => ({
          account: row.accountCode,
          debit: fmt(row.debit),
          credit: fmt(row.credit),
        }));
        const debit = currencySums.reduce((total, row) => total.plus(row.debit), ZERO);
        const credit = currencySums.reduce((total, row) => total.plus(row.credit), ZERO);
        out.push({
          branch: b.code,
          currency,
          lines,
          totalDebit: fmt(debit),
          totalCredit: fmt(credit),
          balanced: debit.equals(credit),
        });
      }
    }
    return out;
  }

}
