import { Prisma } from "@prisma/client";
import { fromDbDate, toDbDate } from "../common/dates";
import type { PrismaService } from "../prisma/prisma.service";
import type {
  CommissionEvent,
  CommissionKind,
  CommissionSource,
  RateRow,
} from "./commissions.rules";

// COMM-01: what was collected, released, trained and taken back, by the person it counts for. The commissions page and the
// payroll read it from here, so a payslip always holds what the page showed.
//
// Who it counts for is who the sellers report names: the subscription's seller, the shop's cashier, whoever made the
// service's invoice. After a handover (SALES-TEAM-01), money counts for whoever looked after the subscription when it
// was collected. A session counts for the trainer written on it, and otherwise for the subscription's trainer.

type Db = Prisma.TransactionClient | PrismaService;

/** Where a commission stands. WAITING: on no payslip yet. DRAFT: on a payslip that is not approved yet. */
export type CommissionState = "WAITING" | "DRAFT" | "APPROVED" | "WAIVED";

export interface FoundEvent extends CommissionEvent {
  /** The invoice's number, or the member of a session. */
  title: string;
  member: string | null;
  state: CommissionState;
  /** What a payslip holds for it; null while it waits. */
  claimed: {
    rate: Prisma.Decimal | null;
    amount: Prisma.Decimal;
    currency: string;
  } | null;
}

interface Row {
  source: CommissionSource;
  sourceId: string;
  kind: CommissionKind;
  branchId: string;
  userId: string;
  month: string;
  at: Date;
  rateMonth: string;
  saleMonth: string;
  base: Prisma.Decimal | null;
  currency: string | null;
  title: string;
  member: string | null;
  givenRate: Prisma.Decimal | null;
  givenAmount: Prisma.Decimal | null;
  givenCurrency: string | null;
  claimedRate: Prisma.Decimal | null;
  claimedAmount: Prisma.Decimal | null;
  claimedCurrency: string | null;
  status: string | null;
  waived: boolean | null;
}

export interface EventFilter {
  /** First and last month, YYYY-MM. */
  from: string;
  to: string;
  /** The first month whose payments can still find a payslip: a release of an older one that never did takes nothing. */
  since: string;
  branchId?: string;
  userIds?: readonly string[];
}

/**
 * Everything that may earn or take back a commission in these months. A release counts only when its payment did: it was
 * given on a payslip and not waived there, or it can still be. Once it is on a payslip, it stays with the person it was
 * given to, also when the sale has another seller now.
 */
export async function commissionEvents(
  db: Db,
  filter: EventFilter,
): Promise<FoundEvent[]> {
  if (filter.userIds?.length === 0) return [];
  const users = filter.userIds
    ? Prisma.sql`AND COALESCE(g."user_id", e."user_id") IN (${Prisma.join([...filter.userIds])})`
    : Prisma.empty;
  const inBranch = (column: Prisma.Sql) =>
    filter.branchId
      ? Prisma.sql`AND ${column} = ${filter.branchId}::uuid`
      : Prisma.empty;
  // By the clock of the branch: its month starts at its own midnight.
  const month = (at: Prisma.Sql) =>
    Prisma.sql`to_char(${at} AT TIME ZONE b."timezone", 'YYYY-MM')`;
  const rows = await db.$queryRaw<Row[]>`
    WITH "sold" AS (
      SELECT i."id", i."branch_id", i."currency"::text AS "currency", i."invoice_no", m."full_name" AS "member",
             to_char(i."issue_date", 'YYYY-MM') AS "sale_month",
             CASE WHEN i."source" = 'POS_SALE' THEN 'SHOP'
                  WHEN i."source" = 'SUBSCRIPTION_SALE' THEN CASE WHEN s."is_renewal" THEN 'RENEWAL' ELSE 'SUBSCRIPTION' END
                  ELSE 'SERVICE' END AS "kind",
             (CASE WHEN i."source" = 'POS_SALE' THEN ps."cashier_id"
                   WHEN i."source" = 'SUBSCRIPTION_SALE' THEN s."seller_id"
                   ELSE i."created_by_id" END)::text AS "user_id",
             s."id" AS "subscription_id"
      FROM "invoices" i
      LEFT JOIN "members" m ON m."id" = i."member_id"
      LEFT JOIN "pos_sales" ps ON ps."id" = i."pos_sale_id"
      LEFT JOIN LATERAL (
        SELECT sub."id", sub."seller_id", sub."is_renewal"
        FROM "invoice_lines" il INNER JOIN "subscriptions" sub ON sub."id" = il."subscription_id"
        WHERE il."invoice_id" = i."id" ORDER BY il."line_no" LIMIT 1
      ) s ON i."source" = 'SUBSCRIPTION_SALE'
      WHERE i."source" IN ('SUBSCRIPTION_SALE', 'POS_SALE', 'SERVICE_BOOKING', 'SERVICE_SALE') ${inBranch(Prisma.sql`i."branch_id"`)}
    ),
    "money" AS (
      SELECT pa."id", pa."amount", pa."created_at", pa."reversed_at", ${month(Prisma.sql`p."paid_at"`)} AS "paid_month",
             i."branch_id", i."currency", i."invoice_no", i."member", i."sale_month", i."kind", b."timezone",
             COALESCE((
               SELECT h."from_user_id"::text FROM "seller_handover_subscriptions" hs
               INNER JOIN "seller_handovers" h ON h."id" = hs."handover_id"
               WHERE hs."subscription_id" = i."subscription_id" AND h."created_at" > pa."created_at"
               ORDER BY h."created_at", h."id" LIMIT 1
             ), i."user_id") AS "user_id"
      FROM "payment_allocations" pa
      INNER JOIN "sold" i ON i."id" = pa."invoice_id"
      INNER JOIN "payments" p ON p."id" = pa."payment_id"
      INNER JOIN "branches" b ON b."id" = i."branch_id"
    ),
    "given" AS (
      SELECT ce."source_type", ce."source_id", ce."user_id"::text AS "user_id", ce."rate", ce."amount", ce."currency"::text AS "currency",
             pp."status"::text AS "status",
             EXISTS (
               SELECT 1 FROM "payroll_slip_lines" l
               WHERE l."slip_id" = ce."payroll_slip_id" AND l."auto" AND l."kind"::text = 'COMMISSION' AND l."waived"
             ) AS "waived"
      FROM "commission_entries" ce
      INNER JOIN "payroll_slips" sl ON sl."id" = ce."payroll_slip_id"
      INNER JOIN "payroll_periods" pp ON pp."id" = sl."period_id"
    ),
    "trained" AS (
      SELECT c."id", c."branch_id", c."created_at", ${month(Prisma.sql`c."created_at"`)} AS "month",
             COALESCE(c."source_reference", s."trainer_id"::text) AS "user_id", m."full_name" AS "member"
      FROM "trainer_session_consumptions" c
      INNER JOIN "subscriptions" s ON s."id" = c."subscription_id"
      INNER JOIN "members" m ON m."id" = s."member_id"
      INNER JOIN "branches" b ON b."id" = c."branch_id"
      WHERE c."source_type" <> 'REVERSAL' ${inBranch(Prisma.sql`c."branch_id"`)}
    ),
    "events" AS (
      SELECT 'ALLOCATION' AS "source", a."id", a."kind", a."branch_id", a."user_id",
             to_char(a."created_at" AT TIME ZONE a."timezone", 'YYYY-MM') AS "month", a."created_at" AS "at",
             a."paid_month" AS "rate_month", a."sale_month", a."amount" AS "base", a."currency", a."invoice_no" AS "title", a."member",
             NULL::numeric AS "given_rate", NULL::numeric AS "given_amount", NULL::text AS "given_currency"
      FROM "money" a
      UNION ALL
      SELECT 'RELEASE', a."id", a."kind", a."branch_id", COALESCE(g."user_id", a."user_id"),
             to_char(a."reversed_at" AT TIME ZONE a."timezone", 'YYYY-MM'), a."reversed_at",
             a."paid_month", a."sale_month", -a."amount", a."currency", a."invoice_no", a."member",
             g."rate", g."amount", g."currency"
      FROM "money" a
      LEFT JOIN "given" g ON g."source_type" = 'ALLOCATION' AND g."source_id" = a."id"
      WHERE a."reversed_at" IS NOT NULL
        AND (NOT g."waived" OR (g."waived" IS NULL AND to_char(a."created_at" AT TIME ZONE a."timezone", 'YYYY-MM') >= ${filter.since}))
      UNION ALL
      SELECT 'SESSION', t."id", 'SESSION', t."branch_id", t."user_id", t."month", t."created_at", t."month", t."month",
             NULL::numeric, NULL::text, t."member", t."member", NULL::numeric, NULL::numeric, NULL::text
      FROM "trained" t
      UNION ALL
      SELECT 'SESSION_BACK', c."id", 'SESSION', t."branch_id", COALESCE(g."user_id", t."user_id"),
             ${month(Prisma.sql`c."created_at"`)}, c."created_at", t."month", t."month",
             NULL::numeric, NULL::text, t."member", t."member", g."rate", g."amount", g."currency"
      FROM "trainer_session_consumptions" c
      INNER JOIN "trained" t ON t."id"::text = c."source_reference"
      INNER JOIN "branches" b ON b."id" = c."branch_id"
      LEFT JOIN "given" g ON g."source_type" = 'SESSION' AND g."source_id" = t."id"
      WHERE c."source_type" = 'REVERSAL' AND (NOT g."waived" OR (g."waived" IS NULL AND t."month" >= ${filter.since}))
    )
    SELECT e."source", e."id"::text AS "sourceId", e."kind", e."branch_id"::text AS "branchId",
           COALESCE(g."user_id", e."user_id") AS "userId", e."month", e."at", e."rate_month" AS "rateMonth", e."sale_month" AS "saleMonth",
           e."base", e."currency", e."title", e."member",
           e."given_rate" AS "givenRate", e."given_amount" AS "givenAmount", e."given_currency" AS "givenCurrency",
           g."rate" AS "claimedRate", g."amount" AS "claimedAmount", g."currency" AS "claimedCurrency", g."status", g."waived"
    FROM "events" e
    LEFT JOIN "given" g ON g."source_type" = e."source" AND g."source_id" = e."id"
    WHERE COALESCE(g."user_id", e."user_id") IS NOT NULL AND e."month" BETWEEN ${filter.from} AND ${filter.to} ${users}
    ORDER BY e."at", e."id"
  `;
  return rows.map(({ givenRate, givenAmount, givenCurrency, ...row }) => ({
    source: row.source,
    sourceId: row.sourceId,
    kind: row.kind,
    branchId: row.branchId,
    userId: row.userId,
    month: row.month,
    at: row.at,
    rateMonth: row.rateMonth,
    saleMonth: row.saleMonth,
    base: row.base,
    currency: row.currency,
    title: row.title,
    member: row.member,
    given:
      givenAmount && givenCurrency
        ? { rate: givenRate, amount: givenAmount, currency: givenCurrency }
        : null,
    claimed:
      row.claimedAmount && row.claimedCurrency
        ? {
            rate: row.claimedRate,
            amount: row.claimedAmount,
            currency: row.claimedCurrency,
          }
        : null,
    state: stateOf(row.status, row.waived),
  }));
}

function stateOf(
  status: string | null,
  waived: boolean | null,
): CommissionState {
  if (status === null) return "WAITING";
  if (waived) return "WAIVED";
  return status === "APPROVED" || status === "CLOSED" ? "APPROVED" : "DRAFT";
}

/** Every rate of these branches, or of all of them. The rows are few: one for each change. */
export async function loadRates(db: Db, branchId?: string): Promise<RateRow[]> {
  const rows = await db.commissionRate.findMany({
    where: branchId ? { branchId } : {},
    orderBy: { fromMonth: "asc" },
  });
  return rows.map((row) => ({
    branchId: row.branchId,
    userId: row.userId,
    fromMonth: fromDbDate(row.fromMonth).slice(0, 7),
    active: row.active,
    subscriptions: row.subscriptions,
    renewals: row.renewals,
    shop: row.shop,
    services: row.services,
    sessionAmount: row.sessionAmount,
    currency: row.currency,
  }));
}

export const monthDate = (month: string): Date => toDbDate(`${month}-01`);
