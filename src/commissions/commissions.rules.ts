import { Prisma } from "@prisma/client";
import { ZERO } from "../common/money";
import { shiftMonth } from "../targets/targets.rules";

// COMM-01: the sums behind a commission. Nothing here reads the database.
//
// The rule the owner chose: a commission is earned when money is collected, not when a sale is written. What is released
// again (a cancellation, a credit note) takes back exactly what it earned, and so does a trainer session that is undone.

/** What a commission is paid for. */
export const COMMISSION_KINDS = [
  "SUBSCRIPTION",
  "RENEWAL",
  "SHOP",
  "SERVICE",
  "SESSION",
] as const;
export type CommissionKind = (typeof COMMISSION_KINDS)[number];

/** Where it comes from. Each source is paid for once, whoever calculates and however often. */
export type CommissionSource =
  "ALLOCATION" | "RELEASE" | "SESSION" | "SESSION_BACK";

/** A commission that found no payslip yet is looked for this many months back, the payroll month included. */
export const MONTHS_BACK = 12;

/** Rates can be written for this month and for this many after it, never for a month that is over. */
export const RATE_MONTHS_AHEAD = 12;

export interface Rates {
  subscriptions: Prisma.Decimal | null;
  renewals: Prisma.Decimal | null;
  shop: Prisma.Decimal | null;
  services: Prisma.Decimal | null;
  sessionAmount: Prisma.Decimal | null;
}

/** One saved row: the branch's own (userId null), or one person's exception there. */
export interface RateRow extends Rates {
  branchId: string;
  userId: string | null;
  /** YYYY-MM. */
  fromMonth: string;
  active: boolean;
  currency: string;
}

export interface EffectiveRates extends Rates {
  /** Of the session amount; percentages have none. */
  currency: string;
  /** True when the person has an exception of their own. */
  own: boolean;
}

/** The row of one person, or of the branch, that holds in a month: the last one written for it or before it. */
export function rowIn(
  rows: readonly RateRow[],
  branchId: string,
  userId: string | null,
  month: string,
): RateRow | null {
  let found: RateRow | null = null;
  for (const row of rows) {
    if (row.branchId !== branchId || row.userId !== userId) continue;
    if (row.fromMonth > month) continue;
    if (!found || row.fromMonth > found.fromMonth) found = row;
  }
  return found;
}

/** A person's row with nothing in it says nothing: they get the branch's rates. */
export function isBlank(row: Rates & { active: boolean }): boolean {
  return (
    row.active &&
    row.subscriptions === null &&
    row.renewals === null &&
    row.shop === null &&
    row.services === null &&
    row.sessionAmount === null
  );
}

/** What one person earns at one branch in one month; null when that is nothing at all. */
export function ratesFor(
  rows: readonly RateRow[],
  branchId: string,
  userId: string,
  month: string,
): EffectiveRates | null {
  const branch = rowIn(rows, branchId, null, month);
  if (!branch?.active) return null;
  const person = rowIn(rows, branchId, userId, month);
  if (person && !person.active) return null;
  return {
    subscriptions: person?.subscriptions ?? branch.subscriptions,
    renewals: person?.renewals ?? branch.renewals,
    shop: person?.shop ?? branch.shop,
    services: person?.services ?? branch.services,
    sessionAmount: person?.sessionAmount ?? branch.sessionAmount,
    currency:
      person && person.sessionAmount !== null
        ? person.currency
        : branch.currency,
    own: person !== null && !isBlank(person),
  };
}

/** The first month a branch pays commissions. What was sold before it earns nothing, even when it is paid for later. */
export function startOf(
  rows: readonly RateRow[],
  branchId: string,
): string | null {
  return rows
    .filter(
      (row) => row.branchId === branchId && row.userId === null && row.active,
    )
    .reduce<string | null>(
      (first, row) =>
        first === null || row.fromMonth < first ? row.fromMonth : first,
      null,
    );
}

export interface CommissionEvent {
  source: CommissionSource;
  sourceId: string;
  kind: CommissionKind;
  branchId: string;
  userId: string;
  /** The month it belongs to, by the branch's own clock. */
  month: string;
  at: Date;
  /** The month whose rates it follows: the day the money was paid, or the day of the session itself. */
  rateMonth: string;
  /** The month of the sale; for a session, of the session. */
  saleMonth: string;
  /** Collected money, negative when it is released; null for a session. */
  base: Prisma.Decimal | null;
  /** Of the money; null for a session, which is paid in the currency of its rate. */
  currency: string | null;
  /** What was already given for the same payment or session, when a payslip holds it. */
  given: {
    rate: Prisma.Decimal | null;
    amount: Prisma.Decimal;
    currency: string;
  } | null;
}

export interface Commission {
  rate: Prisma.Decimal | null;
  amount: Prisma.Decimal;
  currency: string;
}

const percentOf = (
  rates: Rates,
  kind: Exclude<CommissionKind, "SESSION">,
): Prisma.Decimal | null =>
  ({
    SUBSCRIPTION: rates.subscriptions,
    RENEWAL: rates.renewals,
    SHOP: rates.shop,
    SERVICE: rates.services,
  })[kind];

/** What one event is worth; null when it is worth nothing. */
export function commissionOf(
  event: CommissionEvent,
  rows: readonly RateRow[],
): Commission | null {
  // What is taken back is what was given, whatever the rates say now.
  if (event.given)
    return event.given.amount.isZero()
      ? null
      : {
          rate: event.given.rate,
          amount: event.given.amount.negated(),
          currency: event.given.currency,
        };
  const start = startOf(rows, event.branchId);
  if (start === null || event.saleMonth < start) return null;
  const rates = ratesFor(rows, event.branchId, event.userId, event.rateMonth);
  if (!rates) return null;
  if (event.kind === "SESSION") {
    if (!rates.sessionAmount || rates.sessionAmount.isZero()) return null;
    return {
      rate: null,
      amount:
        event.source === "SESSION_BACK"
          ? rates.sessionAmount.negated()
          : rates.sessionAmount,
      currency: rates.currency,
    };
  }
  const rate = percentOf(rates, event.kind);
  if (!rate || rate.isZero() || !event.base || !event.currency) return null;
  // Rounded away from zero at the half, so a release always takes back what its payment gave.
  const amount = event.base
    .times(rate)
    .dividedBy(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return amount.isZero() ? null : { rate, amount, currency: event.currency };
}

/**
 * The earlier months whose commissions a payroll month must leave alone, because their own payslip is still to come: every
 * month that is not approved yet, from the branch's first payroll on. Older ones go into this month.
 */
export function monthsStillOpen(
  month: string,
  payroll: readonly { month: string; approved: boolean }[],
): string[] {
  const first = payroll.reduce<string | null>(
    (least, one) => (least === null || one.month < least ? one.month : least),
    null,
  );
  if (first === null) return [];
  const open: string[] = [];
  for (let back = 1; back < MONTHS_BACK; back += 1) {
    const earlier = shiftMonth(month, -back);
    if (earlier < first) break;
    if (!payroll.some((one) => one.month === earlier && one.approved))
      open.push(earlier);
  }
  return open;
}

export type CommissionSums = Record<CommissionKind, Prisma.Decimal>;

export const noSums = (): CommissionSums => ({
  SUBSCRIPTION: ZERO,
  RENEWAL: ZERO,
  SHOP: ZERO,
  SERVICE: ZERO,
  SESSION: ZERO,
});
