import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { csvText } from "../hr/staffScreensShared";
import { cents, fromCents, say, shiftMonth } from "../targets/targetsShared";

// FIN-PAGES-01: the shapes of the /budgets routes and their words. Shapes follow docs/openapi.json. An expense counts in the month of
// the day on its receipt, once it is approved.

type Label = { ar: string; en: string };
export type BudgetState = "NONE" | "UNDER" | "NEAR" | "OVER";
export type BudgetRow = {
  category: {
    id: string;
    nameAr: string;
    nameEn: string | null;
    isActive: boolean;
  };
  budget: string | null;
  spent: string;
  waiting: string;
  left: string | null;
  usedPercent: number | null;
  state: BudgetState;
  previousSpent: string;
};
export type Budgets = {
  branchId: string;
  branchName: string;
  currency: string;
  month: string;
  currentMonth: string;
  warnPercent: number;
  rows: BudgetRow[];
  totals: {
    budget: string;
    spent: string;
    left: string;
    usedPercent: number | null;
    state: BudgetState;
    waiting: string;
    unplanned: string;
    previousSpent: string;
  };
  year: { month: string; budget: string; spent: string }[];
  can: { manage: boolean };
};

export const BUDGET_STATES: Record<
  BudgetState,
  Label & { tone: NonNullable<StatusBadgeProps["tone"]>; key: string }
> = {
  NONE: { ar: "بلا ميزانية", en: "No budget", tone: "neutral", key: "DRAFT" },
  UNDER: {
    ar: "ضمن الميزانية",
    en: "Within budget",
    tone: "success",
    key: "ON_TRACK",
  },
  NEAR: {
    ar: "قارب الانتهاء",
    en: "Nearly spent",
    tone: "warning",
    key: "DUE",
  },
  OVER: {
    ar: "تجاوز الميزانية",
    en: "Over budget",
    tone: "danger",
    key: "OVERDUE",
  },
};

/** What is left of a category's budget once an expense still being written is counted. Null where there is no budget. */
export function leftAfter(
  row: Pick<BudgetRow, "left"> | undefined,
  amount: string | null,
): string | null {
  if (!row || row.left === null) return null;
  return fromCents(cents(row.left) - cents(amount ?? "0"));
}

/** The months a month's budget can be copied to: the rest of its year, and the year after when none are left. */
export function copyMonths(month: string): string[] {
  const rest = 12 - Number(month.slice(5, 7));
  return Array.from({ length: rest || 12 }, (_, index) =>
    shiftMonth(month, index + 1),
  );
}

export function budgetsCsv(data: Budgets, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const money = `(${data.currency})`;
  return csvText(
    [
      p("الفئة", "Category"),
      `${p("الميزانية", "Budget")} ${money}`,
      `${p("المصروف", "Spent")} ${money}`,
      `${p("بانتظار الموافقة", "Waiting for approval")} ${money}`,
      `${p("الباقي", "Left")} ${money}`,
      p("النسبة", "Percent"),
      p("الحالة", "State"),
      `${p("الشهر السابق", "Month before")} ${money}`,
    ],
    data.rows.map((row) => [
      isArabic
        ? row.category.nameAr
        : row.category.nameEn || row.category.nameAr,
      row.budget ?? "",
      row.spent,
      row.waiting,
      // A sheet would read a minus at the start as a formula, so what is over is said by the state and left as zero here.
      row.left === null ? "" : Number(row.left) < 0 ? "0.00" : row.left,
      row.usedPercent === null ? "" : row.usedPercent,
      say(BUDGET_STATES[row.state], isArabic),
      row.previousSpent,
    ]),
  );
}
