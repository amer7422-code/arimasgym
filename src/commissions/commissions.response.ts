import type { CommissionState } from "./commission-events";
import type { CommissionKind, CommissionSource } from "./commissions.rules";

// COMM-01. Amounts and percentages are strings with two decimals, as everywhere.

export interface CommissionRatesView {
  active: boolean;
  subscriptions: string | null;
  renewals: string | null;
  shop: string | null;
  services: string | null;
  sessionAmount: string | null;
  // Of the session amount.
  currency: string;
}

/** One currency's commissions of one person: what they come from, and where they stand. */
export interface CommissionTotals {
  currency: string;
  total: string;
  kinds: Record<CommissionKind, string>;
  states: Record<CommissionState, string>;
}

/** Why a person has no payslip to hold what waits for them. */
export type NoPayslipReason =
  // Not hired in the staff files, so payroll does not know them.
  | "NO_EMPLOYEE_FILE"
  // Payroll left them out of this month: no approved monthly salary, or one in another currency.
  | "NO_APPROVED_SALARY"
  | "NO_SALARY_AMOUNT"
  | "NOT_MONTHLY"
  | "OTHER_CURRENCY"
  // Not calculated yet: it comes with the payroll.
  | "NOT_CALCULATED"
  // Their payslip is approved already: what came later goes into the next one.
  | "NEXT_PAYSLIP";

export interface CommissionPerson {
  user: { id: string; name: string | null };
  // The branch's currency first; another one only when something was sold in it.
  totals: CommissionTotals[];
  // Null when nothing waits.
  waitingFor: NoPayslipReason | null;
  // What they earn by in this month; null when they earn nothing.
  rates: (CommissionRatesView & { own: boolean }) | null;
}

export interface CommissionsResponse {
  branchId: string;
  branchName: string;
  currency: string;
  month: string;
  today: string;
  // The first month this branch pays commissions; null until the owner switches them on.
  startsOn: string | null;
  // On or off in this month.
  active: boolean;
  // The caller's own, when they earn commissions here or may.
  mine: CommissionPerson | null;
  // Everybody with a commission in the month; empty for whoever sees only their own.
  people: CommissionPerson[];
  // Everybody together, one for each currency; empty like people.
  totals: CommissionTotals[];
  can: { seeAll: boolean; manage: boolean };
}

export interface CommissionDetailRow {
  source: CommissionSource;
  sourceId: string;
  kind: CommissionKind;
  // By the branch's own clock.
  date: string;
  // The invoice's number, or the member of a session.
  title: string;
  member: string | null;
  base: string | null;
  rate: string | null;
  amount: string;
  currency: string;
  state: CommissionState;
}

export interface CommissionDetailResponse {
  branchId: string;
  userId: string;
  month: string;
  rows: CommissionDetailRow[];
  count: number;
  truncated: boolean;
}

export interface CommissionPersonRate {
  user: { id: string; name: string | null };
  // False for somebody who neither sells nor trains here any more.
  earns: boolean;
  // Null: the branch's rates.
  rates: (CommissionRatesView & { fromMonth: string }) | null;
}

export interface CommissionRatesResponse {
  branchId: string;
  currency: string;
  month: string;
  // The first and last month rates can be written for.
  firstMonth: string;
  lastMonth: string;
  branch: (CommissionRatesView & { fromMonth: string }) | null;
  people: CommissionPersonRate[];
  // Later months that have rates of their own already.
  later: string[];
  // Off: no sale is marked as a renewal, so the renewals rate does nothing.
  renewalsMarked: boolean;
}
