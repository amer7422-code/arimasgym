import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  hasPermission,
  scopedBranchIds,
  type StaffContext,
} from "../auth/staff-scope";
import {
  addDays,
  daysBetween,
  fromDbDate,
  isDateString,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../common/dates";
import { fmt, ZERO } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import { openInstalments } from "../subscriptions/instalment-rules";
import type {
  AbsentMembersResponse,
  InstalmentListResponse,
  InstalmentListTotal,
  RefundListResponse,
  SalesPart,
  SellerComparisonResponse,
  SellerComparisonRow,
  SoldSubscriptionsResponse,
} from "./reports.response";

// REP-LISTS-01: the lists behind the reports: instalments, members who stopped coming, refunds, sellers compared and
// subscriptions sold. Everything here only reads. Amounts of two currencies are never added up.

/** A list shows at most this many rows; its totals and count still cover all of them. */
const ROW_LIMIT = 1000;
/** Instalment sales read for one list. Past it the answer says it is cut. */
const INSTALMENT_SALES_LIMIT = 5000;
const MAX_DAYS = 366;

type Branch = { id: string; code: string; name: string; timezone: string };
export type SalesKind = "subscriptions" | "shop" | "services";
export type SellerSale = {
  kind: SalesKind;
  sellerId: string | null;
  sellerName: string | null;
  currency: string;
  amount: Prisma.Decimal;
  count: number;
};

function assertPeriod(from: string, to: string): void {
  if (!isDateString(from) || !isDateString(to) || from > to)
    throw new BadRequestException("from/to must be dates with from <= to");
  if (addDays(from, MAX_DAYS) <= to)
    throw new BadRequestException(`The period can be at most ${MAX_DAYS} days`);
}

/** One row per seller and currency, with what they sold of each kind, the highest total first. */
export function compareSellers(
  sales: readonly SellerSale[],
): SellerComparisonRow[] {
  type Sums = Record<SalesKind, { amount: Prisma.Decimal; count: number }>;
  const rows = new Map<
    string,
    {
      sellerId: string | null;
      sellerName: string | null;
      currency: string;
      sums: Sums;
    }
  >();
  for (const sale of sales) {
    const key = `${sale.sellerId ?? ""}\u0000${sale.currency}`;
    const row = rows.get(key) ?? {
      sellerId: sale.sellerId,
      sellerName: sale.sellerName,
      currency: sale.currency,
      sums: {
        subscriptions: { amount: ZERO, count: 0 },
        shop: { amount: ZERO, count: 0 },
        services: { amount: ZERO, count: 0 },
      },
    };
    row.sums[sale.kind].amount = row.sums[sale.kind].amount.plus(sale.amount);
    row.sums[sale.kind].count += Number(sale.count);
    rows.set(key, row);
  }
  const part = (sum: { amount: Prisma.Decimal; count: number }): SalesPart => ({
    amount: fmt(sum.amount),
    count: sum.count,
  });
  return [...rows.values()]
    .map((row) => ({
      row,
      total: row.sums.subscriptions.amount
        .plus(row.sums.shop.amount)
        .plus(row.sums.services.amount),
    }))
    .sort(
      (a, b) =>
        a.row.currency.localeCompare(b.row.currency) ||
        b.total.comparedTo(a.total) ||
        (a.row.sellerName ?? "\uffff").localeCompare(
          b.row.sellerName ?? "\uffff",
        ),
    )
    .map(({ row, total }) => ({
      sellerId: row.sellerId,
      sellerName: row.sellerName,
      currency: row.currency,
      subscriptions: part(row.sums.subscriptions),
      shop: part(row.sums.shop),
      services: part(row.sums.services),
      total: fmt(total),
    }));
}

/** What is overdue and what falls due in the window, per currency. An instalment due today is not overdue yet. */
export function instalmentTotals(
  rows: readonly {
    currency: string;
    remaining: Prisma.Decimal;
    daysOverdue: number;
  }[],
): InstalmentListTotal[] {
  const sums = new Map<
    string,
    {
      overdue: Prisma.Decimal;
      overdueCount: number;
      upcoming: Prisma.Decimal;
      upcomingCount: number;
    }
  >();
  for (const row of rows) {
    const sum = sums.get(row.currency) ?? {
      overdue: ZERO,
      overdueCount: 0,
      upcoming: ZERO,
      upcomingCount: 0,
    };
    if (row.daysOverdue > 0) {
      sum.overdue = sum.overdue.plus(row.remaining);
      sum.overdueCount += 1;
    } else {
      sum.upcoming = sum.upcoming.plus(row.remaining);
      sum.upcomingCount += 1;
    }
    sums.set(row.currency, sum);
  }
  return [...sums.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, sum]) => ({
      currency,
      overdue: fmt(sum.overdue),
      overdueCount: sum.overdueCount,
      upcoming: fmt(sum.upcoming),
      upcomingCount: sum.upcomingCount,
    }));
}

@Injectable()
export class ReportListsService {
  constructor(private readonly prisma: PrismaService) {}

  private async branches(
    staff: StaffContext,
    branchId?: string,
  ): Promise<Branch[]> {
    const ids = scopedBranchIds(staff, branchId);
    const all = await this.prisma.branch.findMany({
      where: ids === "all" ? {} : { id: { in: ids } },
      select: { id: true, code: true, name: true, timezone: true },
      orderBy: { code: "asc" },
    });
    return all.filter((b) => hasPermission(staff, "report.view", b.id));
  }

  // Unpaid instalments of the branches' members: every overdue one, and those due within the coming days.
  async instalments(
    staff: StaffContext,
    days: number,
    branchId?: string,
  ): Promise<InstalmentListResponse> {
    const branches = await this.branches(staff, branchId);
    if (branches.length === 0)
      return { days, rows: [], count: 0, truncated: false, totals: [] };
    const byId = new Map(branches.map((b) => [b.id, b]));
    const today = new Map(branches.map((b) => [b.id, todayIn(b.timezone)]));
    const latest = [...today.values()].sort().at(-1)!;
    const open = await openInstalments(this.prisma, {
      branchIds: branches.map((b) => b.id),
      dueTo: addDays(latest, days),
      today: (id) => today.get(id) ?? latest,
      limit: INSTALMENT_SALES_LIMIT,
    });
    const all = open.rows
      .filter(
        (row) => row.dueDate <= addDays(today.get(row.homeBranchId)!, days),
      )
      .map((row) => ({
        ...row,
        daysOverdue: Math.max(
          0,
          daysBetween(row.dueDate, today.get(row.homeBranchId)!),
        ),
      }))
      .sort(
        (a, b) =>
          a.dueDate.localeCompare(b.dueDate) ||
          a.memberName.localeCompare(b.memberName) ||
          a.seq - b.seq,
      );
    const shown = all.slice(0, ROW_LIMIT);
    const members = await this.prisma.member.findMany({
      where: { id: { in: [...new Set(shown.map((r) => r.memberId))] } },
      select: { id: true, memberNo: true, phone: true },
    });
    const memberOf = new Map(members.map((m) => [m.id, m]));
    return {
      days,
      rows: shown.map((row) => ({
        branch: byId.get(row.homeBranchId)!.code,
        member: {
          id: row.memberId,
          memberNo: memberOf.get(row.memberId)?.memberNo ?? 0,
          fullName: row.memberName,
          phone: memberOf.get(row.memberId)?.phone ?? null,
        },
        subscriptionId: row.subscriptionId,
        plan: row.planName,
        seq: row.seq,
        dueDate: row.dueDate,
        daysOverdue: row.daysOverdue,
        remaining: fmt(row.remaining),
        currency: row.currency,
      })),
      count: all.length,
      truncated: open.truncated || all.length > shown.length,
      totals: instalmentTotals(all),
    };
  }

  // Active members with a running subscription who have not come in for at least this many days. Someone who never came
  // is counted from the day the subscription started; a subscription still waiting for its first visit is left out.
  async absent(
    staff: StaffContext,
    days: number,
    branchId?: string,
  ): Promise<AbsentMembersResponse> {
    const branches = await this.branches(staff, branchId);
    const rows: AbsentMembersResponse["rows"] = [];
    let count = 0;
    for (const b of branches) {
      const today = todayIn(b.timezone);
      const since = addDays(today, -days);
      // A visit on the day after "since" or later means the member came inside the window.
      const cameFrom = localMidnightUtc(addDays(since, 1), b.timezone);
      const found = await this.prisma.$queryRaw<
        Array<{
          id: string;
          memberNo: number;
          fullName: string;
          phone: string | null;
          plan: string;
          startDate: Date;
          endDate: Date;
          lastVisit: Date | null;
          found: number;
        }>
      >`
        SELECT m."id"::text AS "id", m."member_no" AS "memberNo", m."full_name" AS "fullName", m."phone" AS "phone",
               s."plan" AS "plan", s."start_date" AS "startDate", s."end_date" AS "endDate", v."decided_at" AS "lastVisit",
               (COUNT(*) OVER ())::int AS "found"
        FROM "members" m
        INNER JOIN LATERAL (
          SELECT p."name" AS "plan", x."start_date", x."end_date"
          FROM "subscriptions" x
          INNER JOIN "plans" p ON p."id" = x."plan_id"
          WHERE x."member_id" = m."id" AND x."status" = 'ACTIVE' AND NOT x."awaiting_first_visit"
            AND x."start_date" <= ${toDbDate(today)} AND x."end_date" >= ${toDbDate(today)}
          ORDER BY x."start_date", x."end_date" DESC, x."id"
          LIMIT 1
        ) s ON TRUE
        LEFT JOIN LATERAL (
          SELECT a."decided_at"
          FROM "access_decisions" a
          WHERE a."member_id" = m."id" AND a."result" = 'ALLOWED'
          ORDER BY a."decided_at" DESC
          LIMIT 1
        ) v ON TRUE
        WHERE m."home_branch_id" = ${b.id}::uuid AND m."status" = 'ACTIVE'
          AND s."start_date" <= ${toDbDate(since)}
          AND (v."decided_at" IS NULL OR v."decided_at" < ${cameFrom})
        ORDER BY COALESCE(v."decided_at", s."start_date"::timestamptz), m."member_no"
        LIMIT ${ROW_LIMIT}
      `;
      count += found[0]?.found ?? 0;
      for (const row of found) {
        const lastVisit = row.lastVisit
          ? todayIn(b.timezone, row.lastVisit)
          : null;
        const started = fromDbDate(row.startDate);
        const awayFrom = lastVisit && lastVisit > started ? lastVisit : started;
        rows.push({
          branch: b.code,
          member: {
            id: row.id,
            memberNo: row.memberNo,
            fullName: row.fullName,
            phone: row.phone,
          },
          plan: row.plan,
          endDate: fromDbDate(row.endDate),
          lastVisit,
          daysAway: daysBetween(awayFrom, today),
        });
      }
    }
    rows.sort(
      (a, b) =>
        b.daysAway - a.daysAway || a.member.memberNo - b.member.memberNo,
    );
    return {
      days,
      rows: rows.slice(0, ROW_LIMIT),
      count,
      truncated: count > Math.min(rows.length, ROW_LIMIT),
    };
  }

  // Money given back in the period, one row per receipt, for subscriptions, the shop and services.
  async refunds(
    staff: StaffContext,
    from: string,
    to: string,
    branchId?: string,
  ): Promise<RefundListResponse> {
    assertPeriod(from, to);
    const branches = await this.branches(staff, branchId);
    if (branches.length === 0)
      return { from, to, rows: [], count: 0, truncated: false, totals: [] };
    const zoneOf = new Map(branches.map((b) => [b.id, b]));
    const where: Prisma.PaymentWhereInput = {
      kind: "REFUND",
      OR: branches.map((b) => ({
        branchId: b.id,
        paidAt: {
          gte: localMidnightUtc(from, b.timezone),
          lt: localMidnightUtc(addDays(to, 1), b.timezone),
        },
      })),
    };
    const [payments, sums] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        orderBy: [{ paidAt: "desc" }, { id: "asc" }],
        take: ROW_LIMIT,
        select: {
          id: true,
          receiptNo: true,
          branchId: true,
          paidAt: true,
          amount: true,
          currency: true,
          method: true,
          note: true,
          receivedById: true,
          posSaleId: true,
          serviceBookingId: true,
          member: {
            select: { id: true, memberNo: true, fullName: true, phone: true },
          },
          refundOf: { select: { receiptNo: true } },
        },
      }),
      this.prisma.payment.groupBy({
        by: ["currency"],
        where,
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: { currency: "asc" },
      }),
    ]);
    const staffIds = [
      ...new Set(
        payments.flatMap((p) => (p.receivedById ? [p.receivedById] : [])),
      ),
    ];
    const people = await this.prisma.user.findMany({
      where: { id: { in: staffIds } },
      select: { id: true, fullName: true },
    });
    const nameOf = new Map(people.map((u) => [u.id, u.fullName]));
    const count = sums.reduce((sum, row) => sum + row._count._all, 0);
    return {
      from,
      to,
      rows: payments.map((p) => {
        const branch = zoneOf.get(p.branchId)!;
        return {
          id: p.id,
          receiptNo: p.receiptNo,
          refundOfReceiptNo: p.refundOf?.receiptNo ?? null,
          branch: branch.code,
          date: todayIn(branch.timezone, p.paidAt),
          member: p.member,
          source: p.posSaleId
            ? ("SHOP" as const)
            : p.serviceBookingId
              ? ("SERVICE" as const)
              : ("MEMBER" as const),
          amount: fmt(p.amount),
          currency: p.currency,
          method: p.method,
          reason: p.note?.trim() || null,
          staffName: p.receivedById
            ? (nameOf.get(p.receivedById) ?? null)
            : null,
        };
      }),
      count,
      truncated: count > payments.length,
      totals: sums.map((row) => ({
        currency: row.currency,
        amount: fmt(row._sum.amount),
        count: row._count._all,
      })),
    };
  }

  // What each seller sold in the period: subscriptions by the sale's seller, shop sales by the cashier, services by the
  // staff member who made the invoice. Cancelled shop sales and bookings are left out; a cancelled subscription still
  // counts as sold, as in the monthly statistics. The same two permissions as there decide whose sales show.
  async sellers(
    staff: StaffContext,
    from: string,
    to: string,
    branchId?: string,
    requested?: "own" | "all",
  ): Promise<SellerComparisonResponse> {
    assertPeriod(from, to);
    const branches = await this.branches(staff, branchId);
    const range = Prisma.sql`i."issue_date" >= ${toDbDate(from)} AND i."issue_date" <= ${toDbDate(to)}`;
    const views: Array<"own" | "all"> = [];
    const sales: SellerSale[] = [];
    let mayChoose = branches.length > 0;
    for (const b of branches) {
      const own = hasPermission(staff, "report.sales.own", b.id);
      const all = hasPermission(staff, "report.sales.all", b.id);
      mayChoose &&= own && all;
      const view =
        own && all ? (requested ?? "all") : all ? "all" : own ? "own" : null;
      if (!view) continue;
      views.push(view);
      const mine = (column: Prisma.Sql) =>
        view === "own"
          ? Prisma.sql`AND ${column} = ${staff.userId}::uuid`
          : Prisma.empty;
      const [subscriptions, shop, services] = await Promise.all([
        this.prisma.$queryRaw<Omit<SellerSale, "kind">[]>`
          SELECT s."seller_id"::text AS "sellerId", u."full_name" AS "sellerName", i."currency" AS "currency",
                 COALESCE(SUM(il."line_total"), 0)::numeric AS "amount", COUNT(DISTINCT i."id")::int AS "count"
          FROM "invoices" i
          INNER JOIN "invoice_lines" il ON il."invoice_id" = i."id"
          INNER JOIN "subscriptions" s ON s."id" = il."subscription_id"
          LEFT JOIN "users" u ON u."id" = s."seller_id"
          WHERE i."branch_id" = ${b.id}::uuid AND i."source" = 'SUBSCRIPTION_SALE' AND ${range} ${mine(Prisma.sql`s."seller_id"`)}
          GROUP BY s."seller_id", u."full_name", i."currency"
        `,
        this.prisma.$queryRaw<Omit<SellerSale, "kind">[]>`
          SELECT ps."cashier_id"::text AS "sellerId", u."full_name" AS "sellerName", i."currency" AS "currency",
                 COALESCE(SUM(i."total"), 0)::numeric AS "amount", COUNT(*)::int AS "count"
          FROM "invoices" i
          INNER JOIN "pos_sales" ps ON ps."id" = i."pos_sale_id" AND ps."status" = 'COMPLETED'
          LEFT JOIN "users" u ON u."id" = ps."cashier_id"
          WHERE i."branch_id" = ${b.id}::uuid AND i."source" = 'POS_SALE' AND ${range} ${mine(Prisma.sql`ps."cashier_id"`)}
          GROUP BY ps."cashier_id", u."full_name", i."currency"
        `,
        this.prisma.$queryRaw<Omit<SellerSale, "kind">[]>`
          SELECT i."created_by_id"::text AS "sellerId", u."full_name" AS "sellerName", i."currency" AS "currency",
                 COALESCE(SUM(i."total"), 0)::numeric AS "amount", COUNT(*)::int AS "count"
          FROM "invoices" i
          LEFT JOIN "service_bookings" sb ON sb."id" = i."service_booking_id"
          LEFT JOIN "users" u ON u."id" = i."created_by_id"
          WHERE i."branch_id" = ${b.id}::uuid AND i."source" IN ('SERVICE_BOOKING', 'SERVICE_SALE')
            AND (sb."id" IS NULL OR sb."status" <> 'CANCELLED') AND ${range} ${mine(Prisma.sql`i."created_by_id"`)}
          GROUP BY i."created_by_id", u."full_name", i."currency"
        `,
      ]);
      sales.push(
        ...subscriptions.map((row) => ({
          ...row,
          kind: "subscriptions" as const,
        })),
        ...shop.map((row) => ({ ...row, kind: "shop" as const })),
        ...services.map((row) => ({ ...row, kind: "services" as const })),
      );
    }
    return {
      from,
      to,
      view: views.length === 0 ? null : views.includes("all") ? "all" : "own",
      mayChooseView: mayChoose,
      rows: compareSellers(sales),
    };
  }

  // Every subscription made in the period, the same ones the performance summary counts, with which were renewals.
  // The seller's name shows only to staff who may see everyone's sales in that branch.
  async subscriptionsSold(
    staff: StaffContext,
    from: string,
    to: string,
    branchId?: string,
  ): Promise<SoldSubscriptionsResponse> {
    assertPeriod(from, to);
    const branches = await this.branches(staff, branchId);
    if (branches.length === 0)
      return { from, to, rows: [], count: 0, renewals: 0, truncated: false };
    const byId = new Map(branches.map((b) => [b.id, b]));
    const where: Prisma.SubscriptionWhereInput = {
      OR: branches.map((b) => ({
        soldAtBranchId: b.id,
        createdAt: {
          gte: localMidnightUtc(from, b.timezone),
          lt: localMidnightUtc(addDays(to, 1), b.timezone),
        },
      })),
    };
    const [subs, count, renewals] = await Promise.all([
      this.prisma.subscription.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: ROW_LIMIT,
        select: {
          id: true,
          soldAtBranchId: true,
          createdAt: true,
          startDate: true,
          endDate: true,
          price: true,
          currency: true,
          status: true,
          isRenewal: true,
          member: {
            select: { id: true, memberNo: true, fullName: true, phone: true },
          },
          plan: { select: { name: true } },
          seller: { select: { fullName: true } },
        },
      }),
      this.prisma.subscription.count({ where }),
      this.prisma.subscription.count({
        where: { AND: [where, { isRenewal: true }] },
      }),
    ]);
    return {
      from,
      to,
      rows: subs.map((sub) => {
        const branch = byId.get(sub.soldAtBranchId)!;
        return {
          id: sub.id,
          branch: branch.code,
          date: todayIn(branch.timezone, sub.createdAt),
          member: sub.member,
          plan: sub.plan.name,
          startDate: fromDbDate(sub.startDate),
          endDate: fromDbDate(sub.endDate),
          price: fmt(sub.price),
          currency: sub.currency,
          status: sub.status,
          isRenewal: sub.isRenewal,
          sellerName: hasPermission(staff, "report.sales.all", branch.id)
            ? (sub.seller?.fullName ?? null)
            : null,
        };
      }),
      count,
      renewals,
      truncated: count > subs.length,
    };
  }
}
