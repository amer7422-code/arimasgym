import { Prisma } from "@prisma/client";

// FIN-PAGES-01: how far a month's spending went into its budget, with no database behind it.

export type BudgetState = "NONE" | "UNDER" | "NEAR" | "OVER";

// Whole percent, rounded down, so 100 is only said once the budget is really spent. Null without a budget.
export function usedPercent(
  budget: Prisma.Decimal | null,
  spent: Prisma.Decimal,
): number | null {
  if (!budget || budget.isZero()) return null;
  return spent.times(100).dividedBy(budget).floor().toNumber();
}

export function budgetState(
  budget: Prisma.Decimal | null,
  spent: Prisma.Decimal,
  warnPercent: number,
): BudgetState {
  if (!budget || budget.isZero()) return "NONE";
  if (spent.greaterThan(budget)) return "OVER";
  return spent.times(100).greaterThanOrEqualTo(budget.times(warnPercent))
    ? "NEAR"
    : "UNDER";
}

// The twelve months of the year a month is in.
export function monthsOfYear(month: string): string[] {
  const year = month.slice(0, 4);
  return Array.from(
    { length: 12 },
    (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`,
  );
}
