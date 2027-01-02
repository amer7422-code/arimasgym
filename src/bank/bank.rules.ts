import { Prisma } from "@prisma/client";
import { daysBetween } from "../common/dates";
import { ZERO } from "../common/money";

// FIN-PAGES-01: matching what the bank says with what the books say, with no database behind it. Every amount is signed from
// the club's side: above zero came into the account, below zero went out of it. A day is YYYY-MM-DD.

export interface Movement {
  id: string;
  day: string;
  amount: Prisma.Decimal;
  reference: string | null;
}

/** How far apart the two may be dated when they carry no common reference. */
export const AUTO_MATCH_DAYS = 5;

export interface MatchPair {
  lineId: string;
  bookId: string;
}

// References are typed by people and printed by banks: spaces, dashes and letter case say nothing.
export function sameReference(a: string | null, b: string | null): boolean {
  const left = plainReference(a);
  return left !== "" && left === plainReference(b);
}

function plainReference(value: string | null): string {
  return (value ?? "").replace(/[\s\-_/.#]+/g, "").toLowerCase();
}

// What can be tied without asking: the same amount with the same reference, and then the same amount within a few days. Both
// only where neither side has a second candidate, so nothing is ever guessed between two.
export function autoMatches(
  lines: readonly Movement[],
  book: readonly Movement[],
): MatchPair[] {
  const byReference = onlyPairs(lines, book, (line, entry) =>
    sameReference(line.reference, entry.reference),
  );
  const lineIds = new Set(byReference.map((pair) => pair.lineId));
  const bookIds = new Set(byReference.map((pair) => pair.bookId));
  return [
    ...byReference,
    ...onlyPairs(
      lines.filter((line) => !lineIds.has(line.id)),
      book.filter((entry) => !bookIds.has(entry.id)),
      (line, entry) =>
        Math.abs(daysBetween(line.day, entry.day)) <= AUTO_MATCH_DAYS,
    ),
  ];
}

function onlyPairs(
  lines: readonly Movement[],
  book: readonly Movement[],
  fits: (line: Movement, entry: Movement) => boolean,
): MatchPair[] {
  const byAmount = new Map<string, Movement[]>();
  for (const entry of book) {
    const key = entry.amount.toFixed(2);
    byAmount.set(key, [...(byAmount.get(key) ?? []), entry]);
  }
  const candidates = lines.map((line) => ({
    line,
    entries: (byAmount.get(line.amount.toFixed(2)) ?? []).filter((entry) =>
      fits(line, entry),
    ),
  }));
  const wanted = new Map<string, number>();
  for (const { entries } of candidates)
    for (const entry of entries)
      wanted.set(entry.id, (wanted.get(entry.id) ?? 0) + 1);
  return candidates.flatMap(({ line, entries }) =>
    entries.length === 1 && wanted.get(entries[0].id) === 1
      ? [{ lineId: line.id, bookId: entries[0].id }]
      : [],
  );
}

export function sumAmounts(
  rows: ReadonlyArray<{ amount: Prisma.Decimal }>,
): Prisma.Decimal {
  return rows.reduce((sum, row) => sum.plus(row.amount), ZERO);
}

// What the bank kept for itself: the books expected more to come in, or less to go out, than the bank shows. Null when the bank
// shows more than the books, which no charge explains.
export function bankCharge(
  bankAmount: Prisma.Decimal,
  bookAmount: Prisma.Decimal,
): Prisma.Decimal | null {
  const kept = bookAmount.minus(bankAmount);
  return kept.isNegative() ? null : kept;
}

export interface StatementFigures {
  /** What the written lines leave unexplained between the opening and the closing balance. */
  missing: Prisma.Decimal;
  /** What the books should say once both sides are complete. */
  expected: Prisma.Decimal;
  /** Above zero the books say too little, below zero too much. */
  difference: Prisma.Decimal;
}

export function statementFigures(input: {
  opening: Prisma.Decimal;
  closing: Prisma.Decimal;
  lines: Prisma.Decimal;
  unmatchedLines: Prisma.Decimal;
  outstanding: Prisma.Decimal;
  book: Prisma.Decimal;
}): StatementFigures {
  const expected = input.closing
    .plus(input.outstanding)
    .minus(input.unmatchedLines);
  return {
    missing: input.closing.minus(input.opening).minus(input.lines),
    expected,
    difference: expected.minus(input.book),
  };
}
