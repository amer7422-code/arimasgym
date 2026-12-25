import type { ExpenseMethod, ExpenseStatus } from './expenses.dto';

// EXP-01. Amounts are decimal strings; days are YYYY-MM-DD.
export interface ExpenseCategoryResponse {
  id: string;
  nameAr: string;
  nameEn: string | null;
  accountCode: string;
  isActive: boolean;
}

export interface ExpenseAccountResponse {
  code: string;
  name: string;
}

export interface ExpenseSettingsResponse {
  branchId: string;
  currency: string;
  enabled: boolean;
  approvalLimit: string;
  referenceRequired: boolean;
  payeeRequired: boolean;
  noteRequired: boolean;
  backdateDays: number;
}

/** What the "add expense" form needs in one read. */
export interface ExpenseOptionsResponse extends ExpenseSettingsResponse {
  /** Today in the branch's time zone, the latest day a receipt may carry. */
  today: string;
  /** Cash leaves the open drawer, so a cash expense needs one. */
  drawerOpen: boolean;
  /** The reader approves here, so what they record is posted at once whatever the amount. */
  approves: boolean;
  /** Active categories only. */
  categories: ExpenseCategoryResponse[];
}

export interface ExpensePerson {
  id: string;
  name: string | null;
}

export interface ExpenseResponse {
  id: string;
  expenseNo: string;
  branchId: string;
  branchName: string;
  category: { id: string; nameAr: string; nameEn: string | null };
  amount: string;
  currency: string;
  method: ExpenseMethod;
  payee: string | null;
  reference: string | null;
  note: string | null;
  /** The purchase it pays, when it is a payment to a supplier. */
  purchase: { id: string; purchaseNo: string } | null;
  spentOn: string;
  status: ExpenseStatus;
  requestedBy: ExpensePerson;
  requestedAt: string;
  /** Null when the expense was within the limit, so nobody had to approve it. */
  decidedBy: ExpensePerson | null;
  decidedAt: string | null;
  decisionNote: string | null;
  reversedBy: ExpensePerson | null;
  reversedAt: string | null;
  reversalReason: string | null;
  /** What this reader may do with it now. */
  actions: { approve: boolean; reject: boolean; withdraw: boolean; reverse: boolean };
}

export interface ExpenseTotal {
  categoryId: string;
  nameAr: string;
  nameEn: string | null;
  currency: string;
  amount: string;
  count: number;
}

export interface ExpensePageResponse {
  items: ExpenseResponse[];
  total: number;
  page: number;
  pageSize: number;
  /** Approved expenses of the same filters, per category and currency, the largest first. */
  totals: ExpenseTotal[];
  /** Expenses waiting for approval in the branches in view, whatever the filters. */
  pendingCount: number;
}
