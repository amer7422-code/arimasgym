import type { AccountName } from "../accounting/accountingShared";
import { cents, fromCents } from "../targets/targetsShared";

// FIN-PAGES-01: the shapes of the /bank routes and the small sums of its windows. Shapes follow docs/openapi.json. Amounts are
// signed from the club's side: above zero came into the account, below zero went out of it.

type Person = { id: string; name: string | null };
export type StatementStatus = "OPEN" | "CLOSED";

export type BankAccount = AccountName & {
  balance: string;
  last: {
    id: string;
    endsOn: string;
    closingBalance: string;
    status: StatementStatus;
  } | null;
};
export type BankOptions = {
  branchId: string;
  branchName: string;
  currency: string;
  today: string;
  accounts: BankAccount[];
  can: { reconcile: boolean };
};

export type Statement = {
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
  createdBy: Person;
  createdAt: string;
  closedBy: Person | null;
  closedAt: string | null;
  closeNote: string | null;
  difference: string | null;
};
export type StatementPage = {
  items: Statement[];
  total: number;
  page: number;
  pageSize: number;
};

export type BookLine = {
  id: string;
  entryId: string;
  day: string;
  amount: string;
  sourceType: string;
  memo: string | null;
  reference: string | null;
  afterStatement: boolean;
};
export type StatementLine = {
  id: string;
  lineNo: number;
  bookedOn: string;
  description: string | null;
  reference: string | null;
  amount: string;
  matched: boolean;
  entries: BookLine[];
  charge: { entryId: string; amount: string } | null;
};
export type StatementDetail = Statement & {
  lines: StatementLine[];
  outstanding: BookLine[];
  moreOutstanding: boolean;
  offsets: { id: string; entries: BookLine[] }[];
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
  justMatched: number | null;
  actions: {
    edit: boolean;
    editOpening: boolean;
    close: boolean;
    reopen: boolean;
    remove: boolean;
  };
};

const EASTERN = "٠١٢٣٤٥٦٧٨٩";
/**
 * An amount as people and banks write it, as the server wants it: "1,500.50", "(1,500.50)", "1,500.50-", Arabic digits. Zero is an
 * amount here. Null when it is none.
 */
export function readSigned(text: string): string | null {
  let plain = text
    .replace(/[٠-٩]/g, (digit) => String(EASTERN.indexOf(digit)))
    .replace(/٫/g, ".")
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/[,٬\s\u200e\u200f\u061c]/g, "");
  const inBrackets = /^\((.+)\)$/.exec(plain);
  if (inBrackets?.[1]) plain = `-${inBrackets[1]}`;
  else if (/^[^-]+-$/.test(plain)) plain = `-${plain.slice(0, -1)}`;
  plain = plain.replace(/^\+/, "");
  if (!/^-?\d{1,10}(\.\d{1,2})?$/.test(plain)) return null;
  return Number(plain) === 0 ? "0" : plain;
}

/** The same with nothing below zero. */
export function readMoney(text: string): string | null {
  const amount = readSigned(text);
  return amount === null || amount.startsWith("-") ? null : amount;
}

export const isOut = (amount: string): boolean => Number(amount) < 0;
/** An amount without its sign, for a page that says "in" or "out" beside it. */
export const withoutSign = (amount: string): string => amount.replace(/^-/, "");

export const sumOf = (rows: readonly { amount: string }[]): number =>
  rows.reduce((total, row) => total + cents(row.amount), 0);

export type MatchSum = {
  /** What the chosen lines of the books add up to. */
  chosen: string;
  /** What is left between the two sides, without its sign. */
  apart: string;
  /** equal: tie them. charge: the bank kept the rest. more: the bank shows more than was chosen. */
  state: "equal" | "charge" | "more";
};
/** The same rule as the server's: what the books expected and the bank does not show is what the bank kept. */
export function matchSum(
  lineAmount: string,
  chosen: readonly { amount: string }[],
): MatchSum {
  const total = sumOf(chosen);
  const kept = total - cents(lineAmount);
  return {
    chosen: fromCents(total),
    apart: fromCents(Math.abs(kept)),
    state: kept === 0 ? "equal" : kept > 0 ? "charge" : "more",
  };
}

/** What is most likely the same money first: the same amount, then the nearest day. */
export function likelyFirst(
  line: { amount: string; bookedOn: string },
  entries: readonly BookLine[],
): BookLine[] {
  const day = Date.parse(line.bookedOn);
  const far = (entry: BookLine) => Math.abs(Date.parse(entry.day) - day);
  const same = (entry: BookLine) =>
    cents(entry.amount) === cents(line.amount) ? 0 : 1;
  const way = (entry: BookLine) =>
    isOut(entry.amount) === isOut(line.amount) ? 0 : 1;
  return [...entries].sort(
    (a, b) => same(a) - same(b) || way(a) - way(b) || far(a) - far(b),
  );
}
