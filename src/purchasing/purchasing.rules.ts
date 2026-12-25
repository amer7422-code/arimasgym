import { Prisma } from "@prisma/client";
import { addDays, isDateString } from "../common/dates";
import { fmt, ZERO } from "../common/money";
import type { PurchaseMoney, StaffName } from "./purchasing.response";

type Tx = Prisma.TransactionClient;

export const BACKDATE_DAYS = 366;

/** One line of a supplier's invoice: its amount to two decimals, and what it adds to the shelf in the product's own unit. */
export function lineAmounts(
  quantity: Prisma.Decimal,
  factor: Prisma.Decimal,
  unitCost: Prisma.Decimal,
) {
  return {
    lineTotal: quantity.times(unitCost).toDecimalPlaces(2),
    baseQuantity: quantity.times(factor).toDecimalPlaces(3),
  };
}

/** What one of the product's own unit cost in that line. */
export function baseUnitCost(line: {
  lineTotal: Prisma.Decimal;
  baseQuantity: Prisma.Decimal;
}): Prisma.Decimal {
  return line.lineTotal.dividedBy(line.baseQuantity).toDecimalPlaces(4);
}

/** Approved payments are paid, pending ones are waiting; rejected, withdrawn and reversed ones count for nothing. */
export function purchaseMoney(
  total: Prisma.Decimal,
  payments: { status: string; amount: Prisma.Decimal }[],
): PurchaseMoney {
  const sum = (status: string) =>
    payments
      .filter((p) => p.status === status)
      .reduce((all, p) => all.plus(p.amount), ZERO);
  const paid = sum("APPROVED");
  const waiting = sum("PENDING");
  return {
    total: fmt(total),
    paid: fmt(paid),
    waiting: fmt(waiting),
    owed: fmt(total.minus(paid).minus(waiting)),
  };
}

/** The day on the supplier's invoice. Returns what is wrong, or null. */
export function purchasedOnProblem(day: string, today: string): string | null {
  if (!isDateString(day)) return "purchasedOn is not a real date";
  if (day > today) return "The purchase date cannot be in the future";
  if (day < addDays(today, -BACKDATE_DAYS))
    return `The purchase date can be at most ${BACKDATE_DAYS} days ago`;
  return null;
}

/** CODE-PUR-000001: the next number of that kind in the branch, taken inside the transaction that uses it. */
export async function nextNo(
  tx: Tx,
  branch: { id: string; code: string },
  kind: "purchase" | "stock_transfer",
  label: "PUR" | "TRF",
): Promise<string> {
  const rows = await tx.$queryRaw<{ n: number }[]>`
    INSERT INTO "branch_counters" ("branch_id", "kind", "next") VALUES (${branch.id}::uuid, ${kind}, 2)
    ON CONFLICT ("branch_id", "kind") DO UPDATE SET "next" = "branch_counters"."next" + 1
    RETURNING "next" - 1 AS n`;
  return `${branch.code}-${label}-${String(rows[0].n).padStart(6, "0")}`;
}

export async function staffNames(
  db: Pick<Tx, "user">,
  ids: (string | null)[],
): Promise<(id: string) => StaffName> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const people =
    wanted.length === 0
      ? []
      : await db.user.findMany({
          where: { id: { in: wanted } },
          select: { id: true, fullName: true, phone: true },
        });
  const names = new Map(people.map((p) => [p.id, p.fullName ?? p.phone]));
  return (id) => ({ id, name: names.get(id) ?? null });
}
