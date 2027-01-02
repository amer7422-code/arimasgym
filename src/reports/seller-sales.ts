import { Prisma } from "@prisma/client";
import { toDbDate } from "../common/dates";
import type { PrismaService } from "../prisma/prisma.service";

// REP-LISTS-01, TARGETS-01: what was sold at one branch, by seller. The sellers report and the sales targets read it from
// here, so a target always counts exactly what the report shows.

type Db = Prisma.TransactionClient | PrismaService;

/**
 * SALES-TEAM-01: who made the sale of a subscription, for a query that calls it "s". Handing a seller's customers over
 * moves who looks after them and never who sold to them, so the first handover names the seller. Correcting the seller of
 * one subscription changes "seller_id" itself, as before.
 */
export const SOLD_BY = Prisma.sql`CROSS JOIN LATERAL (
  SELECT COALESCE((
    SELECT h."from_user_id" FROM "seller_handover_subscriptions" hs
    INNER JOIN "seller_handovers" h ON h."id" = hs."handover_id"
    WHERE hs."subscription_id" = s."id" ORDER BY h."created_at", h."id" LIMIT 1
  ), s."seller_id") AS "user_id"
) sold_by`;

export type SalesKind = "subscriptions" | "shop" | "services";
export type SellerSale = {
  kind: SalesKind;
  sellerId: string | null;
  sellerName: string | null;
  currency: string;
  amount: Prisma.Decimal;
  count: number;
};
/** The same, for one calendar month (YYYY-MM) of the period. */
export type MonthSale = SellerSale & { month: string };

/**
 * Subscriptions by the sale's seller, shop sales by the cashier, services by the staff member who made the invoice.
 * Cancelled shop sales and bookings are left out; a cancelled subscription still counts as sold, as in the monthly
 * statistics. With a seller, only theirs.
 */
export async function branchSales(
  prisma: Db,
  branchId: string,
  from: string,
  to: string,
  sellerId?: string,
): Promise<MonthSale[]> {
  const range = Prisma.sql`i."issue_date" >= ${toDbDate(from)} AND i."issue_date" <= ${toDbDate(to)}`;
  const month = Prisma.sql`to_char(i."issue_date", 'YYYY-MM')`;
  const only = (column: Prisma.Sql) =>
    sellerId ? Prisma.sql`AND ${column} = ${sellerId}::uuid` : Prisma.empty;
  const [subscriptions, shop, services] = await Promise.all([
    prisma.$queryRaw<Omit<MonthSale, "kind">[]>`
      SELECT sold_by."user_id"::text AS "sellerId", u."full_name" AS "sellerName", i."currency" AS "currency", ${month} AS "month",
             COALESCE(SUM(il."line_total"), 0)::numeric AS "amount", COUNT(DISTINCT i."id")::int AS "count"
      FROM "invoices" i
      INNER JOIN "invoice_lines" il ON il."invoice_id" = i."id"
      INNER JOIN "subscriptions" s ON s."id" = il."subscription_id"
      ${SOLD_BY}
      LEFT JOIN "users" u ON u."id" = sold_by."user_id"
      WHERE i."branch_id" = ${branchId}::uuid AND i."source" = 'SUBSCRIPTION_SALE' AND ${range} ${only(Prisma.sql`sold_by."user_id"`)}
      GROUP BY sold_by."user_id", u."full_name", i."currency", ${month}
    `,
    prisma.$queryRaw<Omit<MonthSale, "kind">[]>`
      SELECT ps."cashier_id"::text AS "sellerId", u."full_name" AS "sellerName", i."currency" AS "currency", ${month} AS "month",
             COALESCE(SUM(i."total"), 0)::numeric AS "amount", COUNT(*)::int AS "count"
      FROM "invoices" i
      INNER JOIN "pos_sales" ps ON ps."id" = i."pos_sale_id" AND ps."status" = 'COMPLETED'
      LEFT JOIN "users" u ON u."id" = ps."cashier_id"
      WHERE i."branch_id" = ${branchId}::uuid AND i."source" = 'POS_SALE' AND ${range} ${only(Prisma.sql`ps."cashier_id"`)}
      GROUP BY ps."cashier_id", u."full_name", i."currency", ${month}
    `,
    prisma.$queryRaw<Omit<MonthSale, "kind">[]>`
      SELECT i."created_by_id"::text AS "sellerId", u."full_name" AS "sellerName", i."currency" AS "currency", ${month} AS "month",
             COALESCE(SUM(i."total"), 0)::numeric AS "amount", COUNT(*)::int AS "count"
      FROM "invoices" i
      LEFT JOIN "service_bookings" sb ON sb."id" = i."service_booking_id"
      LEFT JOIN "users" u ON u."id" = i."created_by_id"
      WHERE i."branch_id" = ${branchId}::uuid AND i."source" IN ('SERVICE_BOOKING', 'SERVICE_SALE')
        AND (sb."id" IS NULL OR sb."status" <> 'CANCELLED') AND ${range} ${only(Prisma.sql`i."created_by_id"`)}
      GROUP BY i."created_by_id", u."full_name", i."currency", ${month}
    `,
  ]);
  return [
    ...subscriptions.map((row) => ({ ...row, kind: "subscriptions" as const })),
    ...shop.map((row) => ({ ...row, kind: "shop" as const })),
    ...services.map((row) => ({ ...row, kind: "services" as const })),
  ];
}
