import type { BudgetState } from "./budgets.rules";

// FIN-PAGES-01. Amounts are decimal strings in the branch's currency and months YYYY-MM. An expense counts in the month of the
// day on its receipt, once it is approved.

export interface BudgetRowResponse {
  category: {
    id: string;
    nameAr: string;
    nameEn: string | null;
    isActive: boolean;
  };
  budget: string | null;
  spent: string;
  /** Recorded and not approved yet. */
  waiting: string;
  /** Below zero once the budget is passed; null without one. */
  left: string | null;
  usedPercent: number | null;
  state: BudgetState;
  previousSpent: string;
}

export interface BudgetMonthResponse {
  month: string;
  budget: string;
  spent: string;
}

export interface BudgetsResponse {
  branchId: string;
  branchName: string;
  currency: string;
  month: string;
  currentMonth: string;
  warnPercent: number;
  rows: BudgetRowResponse[];
  totals: {
    budget: string;
    /** Spent in the categories that have a budget. */
    spent: string;
    left: string;
    usedPercent: number | null;
    state: BudgetState;
    waiting: string;
    /** Spent in categories without a budget. */
    unplanned: string;
    previousSpent: string;
  };
  year: BudgetMonthResponse[];
  can: { manage: boolean };
}
