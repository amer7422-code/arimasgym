import { Prisma } from "@prisma/client";
import { ZERO } from "../common/money";
import type { MonthSale, SalesKind } from "../reports/seller-sales";

// TARGETS-01: the sums behind a sales target. Nothing here reads the database, and no figure of a target but the target
// itself is ever stored: what was sold is always counted from the invoices.

/** What a target counts: every sale, or one kind of sale only. */
export const TARGET_COUNTS = [
  "ALL",
  "SUBSCRIPTIONS",
  "SHOP",
  "SERVICES",
] as const;
export type TargetCounts = (typeof TARGET_COUNTS)[number];

const KIND_OF: Record<Exclude<TargetCounts, "ALL">, SalesKind> = {
  SUBSCRIPTIONS: "subscriptions",
  SHOP: "shop",
  SERVICES: "services",
};

/** Targets can be written for this month and for this many after it. */
export const MONTHS_AHEAD = 12;

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function shiftMonth(month: string, by: number): string {
  const date = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1),
  );
  return date.toISOString().slice(0, 7);
}

/** The first and last day of a month, and how many days it has. */
export function monthSpan(month: string): {
  from: string;
  to: string;
  days: number;
} {
  const days = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
  ).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(days).padStart(2, "0")}`,
    days,
  };
}

/** Days of the month still to sell in, today included. */
export function daysLeftIn(month: string, today: string): number {
  const now = today.slice(0, 7);
  const { days } = monthSpan(month);
  if (month < now) return 0;
  return month > now ? days : days - Number(today.slice(8, 10)) + 1;
}

// ON_TRACK and BEHIND compare with an even pace over the days that are over; today's sales can only help.
export type TargetStatus =
  | "NOT_STARTED"
  | "ON_TRACK"
  | "BEHIND"
  | "REACHED"
  | "MISSED";

export interface Progress {
  status: TargetStatus;
  /** Whole percent, never rounded up: 100 means that the target was reached. */
  percent: number;
  remaining: Prisma.Decimal;
  /** What an even pace would have sold by the end of yesterday. */
  expected: Prisma.Decimal;
  /** What each day left has to sell; null once reached, or when no day is left. */
  perDay: Prisma.Decimal | null;
  daysLeft: number;
}

export function progressOf(
  target: Prisma.Decimal,
  sold: Prisma.Decimal,
  month: string,
  today: string,
): Progress {
  const { days } = monthSpan(month);
  const daysLeft = daysLeftIn(month, today);
  const over = days - daysLeft;
  const expected = target.times(over).dividedBy(days).toDecimalPlaces(2);
  const reached = sold.greaterThanOrEqualTo(target);
  const remaining = reached ? ZERO : target.minus(sold);
  return {
    status: reached
      ? "REACHED"
      : month > today.slice(0, 7)
        ? "NOT_STARTED"
        : daysLeft === 0
          ? "MISSED"
          : sold.greaterThanOrEqualTo(expected)
            ? "ON_TRACK"
            : "BEHIND",
    percent: target.isZero()
      ? 0
      : Math.max(
          0,
          sold
            .times(100)
            .dividedBy(target)
            .toDecimalPlaces(0, Prisma.Decimal.ROUND_DOWN)
            .toNumber(),
        ),
    remaining,
    expected,
    perDay:
      reached || daysLeft === 0
        ? null
        : remaining
            .dividedBy(daysLeft)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_UP),
    daysLeft,
  };
}

export interface Sold {
  parts: Record<SalesKind, { amount: Prisma.Decimal; count: number }>;
  /** Every kind together. */
  total: Prisma.Decimal;
  /** Only what the target counts. */
  counted: Prisma.Decimal;
  /** Counted sales in another currency, which are never added to the target. */
  others: { currency: string; amount: Prisma.Decimal }[];
}

/** One month's sales of a seller, or of the whole branch when no seller is given, in the target's currency. */
export function soldOf(
  sales: readonly MonthSale[],
  month: string,
  currency: string,
  counts: TargetCounts,
  sellerId?: string,
): Sold {
  const sold: Sold = {
    parts: {
      subscriptions: { amount: ZERO, count: 0 },
      shop: { amount: ZERO, count: 0 },
      services: { amount: ZERO, count: 0 },
    },
    total: ZERO,
    counted: ZERO,
    others: [],
  };
  const others = new Map<string, Prisma.Decimal>();
  for (const sale of sales) {
    if (sale.month !== month) continue;
    if (sellerId !== undefined && sale.sellerId !== sellerId) continue;
    const counted = counts === "ALL" || KIND_OF[counts] === sale.kind;
    if (sale.currency !== currency) {
      if (counted)
        others.set(
          sale.currency,
          (others.get(sale.currency) ?? ZERO).plus(sale.amount),
        );
      continue;
    }
    const part = sold.parts[sale.kind];
    part.amount = part.amount.plus(sale.amount);
    part.count += Number(sale.count);
    sold.total = sold.total.plus(sale.amount);
    if (counted) sold.counted = sold.counted.plus(sale.amount);
  }
  sold.others = [...others]
    .filter(([, amount]) => !amount.isZero())
    .map(([code, amount]) => ({ currency: code, amount }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
  return sold;
}
