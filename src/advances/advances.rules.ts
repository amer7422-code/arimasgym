import { Prisma } from "@prisma/client";
import { ZERO } from "../common/money";

// ADV-01 (owner's rule, 2027-01-01): part of a month's salary paid before its end and taken whole from that same month's
// payslip. This file holds the numbers only, so they can be tested without a database.

export const ADVANCE_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "PAID",
  "RETURNED",
] as const;
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number];

// As for expenses: a card is money coming in, so it does not pay an advance.
export const ADVANCE_METHODS = [
  "CASH",
  "BANK_TRANSFER",
  "MOBILE_WALLET",
] as const;
export type AdvanceMethod = (typeof ADVANCE_METHODS)[number];

/** What counts toward the month's limit: a request does from the moment it is sent, so two cannot pass together. */
export const COUNTED_STATUSES: AdvanceStatus[] = [
  "PENDING",
  "APPROVED",
  "PAID",
];

export interface AdvanceRules {
  enabled: boolean;
  maxPercent: Prisma.Decimal;
  maxPerMonth: number;
  fromDay: number;
  untilDay: number;
  staffMayAsk: boolean;
  reasonRequired: boolean;
  referenceRequired: boolean;
}

/** Off until the owner switches it on. */
export const DEFAULT_ADVANCE_RULES: AdvanceRules = {
  enabled: false,
  maxPercent: new Prisma.Decimal(30),
  maxPerMonth: 1,
  fromDay: 1,
  untilDay: 31,
  staffMayAsk: true,
  reasonRequired: false,
  referenceRequired: true,
};

/** The share of the month's base pay that can be taken early, never rounded up. */
export function advanceLimit(
  basePay: Prisma.Decimal,
  maxPercent: Prisma.Decimal,
): Prisma.Decimal {
  return basePay
    .times(maxPercent)
    .dividedBy(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
}

export interface AdvanceRoom {
  limit: Prisma.Decimal;
  used: Prisma.Decimal;
  left: Prisma.Decimal;
  timesLeft: number;
}

/** What is left of the month's limit after the advances asked for, approved and paid in it. */
export function advanceRoom(
  basePay: Prisma.Decimal,
  rules: Pick<AdvanceRules, "maxPercent" | "maxPerMonth">,
  counted: readonly { amount: Prisma.Decimal }[],
): AdvanceRoom {
  const limit = advanceLimit(basePay, rules.maxPercent);
  const used = counted.reduce((sum, one) => sum.plus(one.amount), ZERO);
  const left = limit.minus(used);
  return {
    limit,
    used,
    left: left.isNegative() ? ZERO : left,
    timesLeft: Math.max(0, rules.maxPerMonth - counted.length),
  };
}

/** Why nobody can ask now, or null. NO_SALARY: no approved monthly salary in the branch's currency. */
export type AdvanceProblem = "OFF" | "DAYS" | "NO_SALARY" | "TIMES" | "FULL";

/** `day` is the day of the month in the branch. A last day past the end of a short month means its last day. */
export function advanceProblem(
  rules: AdvanceRules,
  day: number,
  room: AdvanceRoom | null,
): AdvanceProblem | null {
  if (!rules.enabled) return "OFF";
  if (day < rules.fromDay || day > rules.untilDay) return "DAYS";
  if (!room || room.limit.isZero()) return "NO_SALARY";
  if (room.timesLeft === 0) return "TIMES";
  if (room.left.isZero()) return "FULL";
  return null;
}

/** An advance belongs to its own month: once that is over, a request nobody paid is asked for again. */
export function isExpired(
  status: string,
  month: string,
  thisMonth: string,
): boolean {
  return (status === "PENDING" || status === "APPROVED") && month < thisMonth;
}
