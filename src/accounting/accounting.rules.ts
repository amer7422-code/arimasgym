import type { AccountType, Prisma } from "@prisma/client";
import { addDays, daysBetween, isDateString } from "../common/dates";
import { ZERO } from "../common/money";
import { ACCOUNTS } from "../finance/ledger.service";

// ACC-02: the rules of the accounting section with no database behind them. A month is YYYY-MM and a day YYYY-MM-DD, both
// in the branch's time zone.

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isMonth(value: string): boolean {
  return MONTH_RE.test(value);
}

export function addMonths(month: string, count: number): string {
  const [year, index] = month.split("-").map(Number);
  const at = new Date(Date.UTC(year, index - 1 + count, 1));
  return at.toISOString().slice(0, 7);
}

export function firstDay(month: string): string {
  return `${month}-01`;
}

export function lastDay(month: string): string {
  return addDays(firstDay(addMonths(month, 1)), -1);
}

export function monthOf(day: string): string {
  return day.slice(0, 7);
}

// What the income statement compares with: the same number of whole months before, or the same number of days.
export function previousPeriod(
  from: string,
  to: string,
): { from: string; to: string } {
  const wholeMonths =
    from === firstDay(monthOf(from)) && to === lastDay(monthOf(to));
  if (!wholeMonths)
    return {
      from: addDays(from, -(daysBetween(from, to) + 1)),
      to: addDays(from, -1),
    };
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [toYear, toMonth] = to.split("-").map(Number);
  const months = (toYear - fromYear) * 12 + (toMonth - fromMonth) + 1;
  return {
    from: firstDay(addMonths(monthOf(from), -months)),
    to: addDays(from, -1),
  };
}

// Assets and expenses grow on the debit side; what is owed, the owners' share and revenue on the credit side.
export function growsOnDebit(type: AccountType): boolean {
  return type === "ASSET" || type === "EXPENSE";
}

export function naturalAmount(
  type: AccountType,
  debit: Prisma.Decimal,
  credit: Prisma.Decimal,
): Prisma.Decimal {
  return growsOnDebit(type) ? debit.minus(credit) : credit.minus(debit);
}

export type CashFlowSection = "OPERATING" | "INVESTING" | "FINANCING";

// Where the other side of a cash movement belongs: what members, staff and suppliers pay or are paid is the club's daily
// work, other things the club owns are investments, and loans and the owners' money are financing.
export function cashFlowSection(
  type: AccountType,
  code: string,
): CashFlowSection {
  if (type === "REVENUE" || type === "EXPENSE") return "OPERATING";
  if (type === "EQUITY") return "FINANCING";
  if (type === "LIABILITY")
    return code.startsWith("23") ? "FINANCING" : "OPERATING";
  return code.startsWith("15") ? "INVESTING" : "OPERATING";
}

// ---------- Manual journals ----------

export type JournalKind = "GENERAL" | "OPENING";

export interface JournalLineInput {
  accountCode: string;
  debit: Prisma.Decimal;
  credit: Prisma.Decimal;
  description: string | null;
}

export interface JournalAccount {
  code: string;
  type: AccountType;
  isPosting: boolean;
  isActive: boolean;
}

// What a member owes is counted per member from invoices and payments, and what an employee owes per advance (ADV-01). A
// line with no member or no advance would leave the account saying something no file says.
export const ACCOUNTS_WITHOUT_JOURNALS: readonly string[] = [
  ACCOUNTS.RECEIVABLES,
  ACCOUNTS.STAFF_ADVANCES,
];
export const MAX_JOURNAL_LINES = 50;

// Opening balances are written account by account; whatever is left over is the opening balance account's.
export function withOpeningBalance(
  lines: readonly JournalLineInput[],
): JournalLineInput[] {
  const others = lines.filter(
    (line) => line.accountCode !== ACCOUNTS.OPENING_EQUITY,
  );
  const difference = others.reduce(
    (sum, line) => sum.plus(line.debit).minus(line.credit),
    ZERO,
  );
  if (difference.isZero()) return others;
  const left = difference.abs();
  return [
    ...others,
    {
      accountCode: ACCOUNTS.OPENING_EQUITY,
      debit: difference.isNegative() ? left : ZERO,
      credit: difference.isNegative() ? ZERO : left,
      description: null,
    },
  ];
}

// Returns what is wrong with the lines, or null.
export function journalLinesProblem(
  kind: JournalKind,
  lines: readonly JournalLineInput[],
  accounts: ReadonlyMap<string, JournalAccount>,
): string | null {
  if (lines.length < 2) return "A journal needs at least two lines";
  if (lines.length > MAX_JOURNAL_LINES)
    return `A journal has at most ${MAX_JOURNAL_LINES} lines`;
  for (const line of lines) {
    if (line.debit.isNegative() || line.credit.isNegative())
      return "An amount cannot be below zero";
    if (line.debit.isZero() === line.credit.isZero())
      return "Each line is either a debit or a credit";
    const account = accounts.get(line.accountCode);
    if (!account || !account.isPosting || !account.isActive)
      return `Account ${line.accountCode} cannot be used: it is unknown, off or a heading`;
    if (ACCOUNTS_WITHOUT_JOURNALS.includes(line.accountCode))
      return "What members owe changes only through their invoices and payments, and what staff owe only through their advances";
    if (
      kind === "OPENING" &&
      (account.type === "REVENUE" || account.type === "EXPENSE")
    )
      return "Opening balances are for what the branch owns and owes, not for revenue or expenses";
  }
  if (
    kind === "OPENING" &&
    new Set(lines.map((line) => line.accountCode)).size !== lines.length
  )
    return "Each account has one opening balance";
  const difference = lines.reduce(
    (sum, line) => sum.plus(line.debit).minus(line.credit),
    ZERO,
  );
  return difference.isZero()
    ? null
    : "The debits and the credits of a journal are equal";
}

// The day a journal counts on: a real day, not after today, and at most backdateDays ago. Opening balances may go back a
// year, because a branch usually starts its books from the beginning of one.
export function journalDayProblem(
  day: string,
  today: string,
  backdateDays: number,
): string | null {
  if (!isDateString(day)) return "entryDate is not a real date";
  if (day > today) return "A journal cannot be dated in the future";
  if (day < addDays(today, -backdateDays))
    return `A journal can be dated at most ${backdateDays} days ago (accounting settings)`;
  return null;
}

// Someone who approves journals posts their own at once, unless the branch asks for a second person.
export function journalWaits(
  approves: boolean,
  secondPersonRequired: boolean,
): boolean {
  return !approves || secondPersonRequired;
}

// ---------- Closing months ----------

// Months are closed in order, so the figures of a closed month never move: the first month after the last closed one, or the
// month of the first entry. null when nothing that has ended is left to close.
export function nextMonthToClose(input: {
  firstEntryMonth: string | null;
  closedMonths: ReadonlySet<string>;
  currentMonth: string;
}): string | null {
  if (!input.firstEntryMonth) return null;
  for (
    let month = input.firstEntryMonth;
    month < input.currentMonth;
    month = addMonths(month, 1)
  ) {
    if (!input.closedMonths.has(month)) return month;
  }
  return null;
}

// A month closes by itself once it has been over for this many days.
export function closesByItself(
  month: string,
  today: string,
  closeAfterDays: number,
): boolean {
  return today > addDays(lastDay(month), closeAfterDays);
}
