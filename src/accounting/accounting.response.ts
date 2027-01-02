import type { AccountType, PaymentMethod } from "@prisma/client";
import type { IncomeStatus, JournalStatus } from "./accounting.dto";
import type { JournalKind } from "./accounting.rules";

// ACC-02. Amounts are decimal strings, days YYYY-MM-DD in the branch's time zone. Two currencies are never added together:
// every figure stands under its own.

export interface AccountName {
  code: string;
  nameAr: string;
  nameEn: string;
}

export interface CurrencyAmount {
  currency: string;
  amount: string;
}

export interface AccountingPerson {
  id: string;
  name: string | null;
}

// ---------- Settings and forms ----------

export interface AccountingSettingsResponse {
  branchId: string;
  currency: string;
  journalsEnabled: boolean;
  secondPersonRequired: boolean;
  backdateDays: number;
  incomeEnabled: boolean;
  incomeReferenceRequired: boolean;
  autoCloseMonth: boolean;
  closeAfterDays: number;
}

/** What the forms need in one read. */
export interface AccountingOptionsResponse extends AccountingSettingsResponse {
  today: string;
  drawerOpen: boolean;
  /** The reader's journals are posted at once. */
  postsAtOnce: boolean;
  /** The last day of the latest closed month; an entry goes after it. */
  closedUntil: string | null;
  /** Opening balances are written or wait for approval; a new set needs the old one reversed. */
  hasOpeningBalances: boolean;
  /** Accounts a manual journal may use. */
  accounts: Array<AccountName & { type: AccountType }>;
  /** Accounts other income may go to. */
  incomeAccounts: AccountName[];
  can: {
    createJournal: boolean;
    recordIncome: boolean;
    closeMonth: boolean;
    reopenMonth: boolean;
    manageAccounts: boolean;
  };
}

// ---------- Chart of accounts ----------

export interface AccountResponse extends AccountName {
  type: AccountType;
  parentCode: string | null;
  /** A heading: other accounts go under it and it receives no entries. */
  isHeading: boolean;
  isCash: boolean;
  /** The app posts to it by itself, so it stays on and in its place. */
  isSystem: boolean;
  isActive: boolean;
  /** Its balance now, on the side it grows on, per currency. Empty for a heading and when nothing was ever posted. */
  balances: CurrencyAmount[];
}

// ---------- Overview ----------

export interface OverviewCurrency {
  currency: string;
  month: { revenue: string; expenses: string; net: string };
  previousMonth: { revenue: string; expenses: string; net: string };
  /** Drawer, cards, bank and wallet. */
  cash: Array<AccountName & { amount: string }>;
  cashTotal: string;
  /** What members owe the club, less what the club owes them. */
  receivables: string;
  /** Everything the branch owes: salaries, suppliers, taxes, loans. */
  payables: string;
  /** The last six months, this one included, oldest first. */
  trend: Array<{
    month: string;
    revenue: string;
    expenses: string;
    net: string;
  }>;
}

export interface OverviewResponse {
  month: string;
  today: string;
  currencies: OverviewCurrency[];
  journalsWaiting: number;
  /** For one branch: the next month that may be closed. */
  monthToClose: string | null;
  closedUntil: string | null;
}

// ---------- Entries ----------

/** The screen an entry's own document is on. */
export type EntryLink =
  | { kind: "member"; memberId: string }
  | { kind: "expenses" }
  | { kind: "payroll" }
  | { kind: "advances" }
  | { kind: "cash" }
  | { kind: "invoices" }
  | { kind: "journals" }
  | { kind: "income" }
  | { kind: "assets" }
  | { kind: "bank" };

export interface EntryResponse {
  id: string;
  branchId: string;
  branchName: string;
  day: string;
  postedAt: string;
  sourceType: string;
  sourceId: string | null;
  memo: string | null;
  currency: string;
  total: string;
  createdBy: AccountingPerson | null;
  /** The entry this one takes back, and the one that took this one back. */
  reversalOfId: string | null;
  reversedById: string | null;
}

export interface EntryPageResponse {
  items: EntryResponse[];
  total: number;
  page: number;
  pageSize: number;
}

export interface EntryDetailResponse extends EntryResponse {
  lines: Array<
    AccountName & {
      id: string;
      debit: string;
      credit: string;
      member: AccountingPerson | null;
    }
  >;
  link: EntryLink | null;
}

// ---------- General ledger ----------

export interface LedgerRow {
  entryId: string;
  day: string;
  branchName: string;
  sourceType: string;
  memo: string | null;
  debit: string;
  credit: string;
  /** After this line, on the side the account grows on. */
  balance: string;
}

export interface LedgerResponse {
  account: AccountName & { type: AccountType };
  currency: string;
  /** Every currency the account was ever posted in. */
  currencies: string[];
  from: string;
  to: string;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
  items: LedgerRow[];
  total: number;
  page: number;
  pageSize: number;
}

// ---------- Statements ----------

export interface TrialBalanceCurrency {
  currency: string;
  rows: Array<
    AccountName & {
      type: AccountType;
      openingDebit: string;
      openingCredit: string;
      debit: string;
      credit: string;
      closingDebit: string;
      closingCredit: string;
    }
  >;
  totals: {
    openingDebit: string;
    openingCredit: string;
    debit: string;
    credit: string;
    closingDebit: string;
    closingCredit: string;
  };
  balanced: boolean;
}

export interface TrialBalanceResponse {
  from: string;
  to: string;
  currencies: TrialBalanceCurrency[];
}

export type StatementRow = AccountName & { amount: string; previous: string };

export interface IncomeStatementCurrency {
  currency: string;
  revenue: StatementRow[];
  expenses: StatementRow[];
  totals: { revenue: string; expenses: string; net: string };
  previous: { revenue: string; expenses: string; net: string };
}

export interface IncomeStatementResponse {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  currencies: IncomeStatementCurrency[];
}

export interface BalanceSheetCurrency {
  currency: string;
  assets: Array<AccountName & { amount: string }>;
  liabilities: Array<AccountName & { amount: string }>;
  equity: Array<AccountName & { amount: string }>;
  /** Profit or loss of the years before this one. */
  earlierResult: string;
  /** Profit or loss from the first of January to the day asked for. */
  yearResult: string;
  totals: { assets: string; liabilities: string; equity: string };
  balanced: boolean;
}

export interface BalanceSheetResponse {
  asOf: string;
  currencies: BalanceSheetCurrency[];
}

export interface CashFlowCurrency {
  currency: string;
  opening: string;
  operating: Array<AccountName & { amount: string }>;
  investing: Array<AccountName & { amount: string }>;
  financing: Array<AccountName & { amount: string }>;
  totals: {
    operating: string;
    investing: string;
    financing: string;
    net: string;
  };
  closing: string;
}

export interface CashFlowResponse {
  from: string;
  to: string;
  currencies: CashFlowCurrency[];
}

// ---------- Manual journals ----------

export interface JournalResponse {
  id: string;
  journalNo: string;
  kind: JournalKind;
  branchId: string;
  branchName: string;
  entryDate: string;
  memo: string;
  currency: string;
  total: string;
  status: JournalStatus;
  lines: Array<
    AccountName & { debit: string; credit: string; description: string | null }
  >;
  requestedBy: AccountingPerson;
  requestedAt: string;
  decidedBy: AccountingPerson | null;
  decidedAt: string | null;
  decisionNote: string | null;
  entryId: string | null;
  reversedBy: AccountingPerson | null;
  reversedAt: string | null;
  reversalReason: string | null;
  reversalEntryId: string | null;
  actions: {
    approve: boolean;
    reject: boolean;
    withdraw: boolean;
    reverse: boolean;
  };
}

export interface JournalPageResponse {
  items: JournalResponse[];
  total: number;
  page: number;
  pageSize: number;
  pendingCount: number;
}

// ---------- Other income ----------

export interface IncomeResponse {
  id: string;
  incomeNo: string;
  branchId: string;
  branchName: string;
  account: AccountName;
  amount: string;
  currency: string;
  method: PaymentMethod;
  payer: string | null;
  reference: string | null;
  note: string | null;
  receivedOn: string;
  status: IncomeStatus;
  recordedBy: AccountingPerson;
  recordedAt: string;
  entryId: string;
  reversedBy: AccountingPerson | null;
  reversedAt: string | null;
  reversalReason: string | null;
  actions: { reverse: boolean };
}

export interface IncomePageResponse {
  items: IncomeResponse[];
  total: number;
  page: number;
  pageSize: number;
  /** What was received and not given back, for the same filters. */
  totals: Array<
    AccountName & { currency: string; amount: string; count: number }
  >;
}

// ---------- Months ----------

/** OTHER: part of the month is in a period of other dates, so it is not closed from here. */
export type MonthState = "FUTURE" | "CURRENT" | "OPEN" | "CLOSED" | "OTHER";

export interface MonthResponse {
  month: string;
  state: MonthState;
  entries: number;
  journalsWaiting: number;
  results: Array<{
    currency: string;
    revenue: string;
    expenses: string;
    net: string;
  }>;
  closedAt: string | null;
  closedBy: AccountingPerson | null;
  /** Closed by the app, as the branch's settings say. */
  automatic: boolean;
  note: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
  actions: { close: boolean; reopen: boolean };
}

export interface MonthsResponse {
  branchId: string;
  branchName: string;
  year: number;
  months: MonthResponse[];
  monthToClose: string | null;
  autoCloseMonth: boolean;
  closeAfterDays: number;
}
