import type {
  AccountingPerson,
  AccountName,
} from "../accounting/accounting.response";

// FIN-PAGES-01. Amounts are signed decimal strings from the club's side: above zero came into the account. Days are YYYY-MM-DD
// in the branch's time zone.

export type StatementStatus = "OPEN" | "CLOSED";

export interface BankAccountResponse extends AccountName {
  /** What the books say now. */
  balance: string;
  /** The last statement; the next one starts after it, with its closing balance. */
  last: {
    id: string;
    endsOn: string;
    closingBalance: string;
    status: StatementStatus;
  } | null;
}

export interface BankOptionsResponse {
  branchId: string;
  branchName: string;
  currency: string;
  today: string;
  accounts: BankAccountResponse[];
  can: { reconcile: boolean };
}

export interface StatementResponse {
  id: string;
  branchId: string;
  account: AccountName;
  startsOn: string;
  endsOn: string;
  currency: string;
  openingBalance: string;
  closingBalance: string;
  note: string | null;
  status: StatementStatus;
  lineCount: number;
  matchedCount: number;
  createdBy: AccountingPerson;
  createdAt: string;
  closedBy: AccountingPerson | null;
  closedAt: string | null;
  closeNote: string | null;
  /** What was left when it was closed. */
  difference: string | null;
}

export interface StatementPageResponse {
  items: StatementResponse[];
  total: number;
  page: number;
  pageSize: number;
}

/** A line of the books on this account. */
export interface BookLineResponse {
  id: string;
  entryId: string;
  day: string;
  amount: string;
  sourceType: string;
  memo: string | null;
  reference: string | null;
  /** Dated after the statement: it can still be what the bank shows, written down late. */
  afterStatement: boolean;
}

export interface StatementLineResponse {
  id: string;
  lineNo: number;
  bookedOn: string;
  description: string | null;
  reference: string | null;
  amount: string;
  matched: boolean;
  entries: BookLineResponse[];
  /** The bank charge posted from this line. */
  charge: { entryId: string; amount: string } | null;
}

/** Lines of the books that cancel each other out and never reached the bank. */
export interface OffsetGroupResponse {
  id: string;
  entries: BookLineResponse[];
}

export interface StatementDetailResponse extends StatementResponse {
  lines: StatementLineResponse[];
  /** What the books say and the bank does not, oldest first. */
  outstanding: BookLineResponse[];
  /** More are waiting than are listed. */
  moreOutstanding: boolean;
  offsets: OffsetGroupResponse[];
  figures: {
    linesTotal: string;
    missing: string;
    unmatchedLines: number;
    unmatchedTotal: string;
    outstandingTotal: string;
    bookBalance: string;
    expected: string;
    difference: string;
  };
  /** Tied by the last automatic match. */
  justMatched: number | null;
  actions: {
    edit: boolean;
    editOpening: boolean;
    close: boolean;
    reopen: boolean;
    remove: boolean;
  };
}
