import { Prisma } from "@prisma/client";
import { addDays, localMidnightUtc, todayIn } from "../common/dates";

// PAY-EXTRAS-01 (owner's rule, 2027-01-01): fixed monthly allowances, and overtime that a manager approves before it is
// paid. This file holds the numbers only, so they can be tested without a database.

const MINUTE = 60_000;

export const OVERTIME_STATES = ["WAITING", "APPROVED", "REJECTED"] as const;
export type OvertimeState = (typeof OVERTIME_STATES)[number];

export const ALLOWANCE_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
] as const;
export type AllowanceStatus = (typeof ALLOWANCE_STATUSES)[number];

/** Where an allowance stands in a month. */
export type AllowanceState =
  "WAITING" | "UPCOMING" | "ACTIVE" | "ENDED" | "REJECTED" | "CANCELLED";

export interface PayExtraRules {
  overtimeEnabled: boolean;
  dayPercent: Prisma.Decimal;
  nightPercent: Prisma.Decimal;
  nightFromMinute: number;
  nightUntilMinute: number;
  minMinutes: number;
  hoursPerDay: Prisma.Decimal;
  withAllowances: boolean;
  allowancesEnabled: boolean;
}

/** Both off until the owner switches them on. */
export const DEFAULT_PAY_EXTRA_RULES: PayExtraRules = {
  overtimeEnabled: false,
  dayPercent: new Prisma.Decimal(35),
  nightPercent: new Prisma.Decimal(70),
  nightFromMinute: 19 * 60,
  nightUntilMinute: 7 * 60,
  minMinutes: 30,
  hoursPerDay: new Prisma.Decimal(8),
  withAllowances: true,
  allowancesEnabled: false,
};

export interface SplitMinutes {
  day: number;
  night: number;
}

/**
 * The first `minutes` after `from`, by day and by night on the branch's own clock. The night may pass midnight; one that
 * starts when it ends is no night at all.
 */
export function splitMinutes(
  from: Date,
  minutes: number,
  night: Pick<PayExtraRules, "nightFromMinute" | "nightUntilMinute">,
  timeZone: string,
): SplitMinutes {
  const start = from.getTime();
  const end = start + minutes * MINUTE;
  const at = (date: string, minute: number) =>
    localMidnightUtc(date, timeZone).getTime() + minute * MINUTE;
  let inNight = 0;
  if (night.nightFromMinute !== night.nightUntilMinute) {
    const passesMidnight = night.nightUntilMinute < night.nightFromMinute;
    const first = addDays(todayIn(timeZone, from), -1);
    const last = todayIn(timeZone, new Date(end));
    for (let date = first; date <= last; date = addDays(date, 1)) {
      const opens = at(date, night.nightFromMinute);
      const closes = at(
        passesMidnight ? addDays(date, 1) : date,
        night.nightUntilMinute,
      );
      inNight += Math.max(0, Math.min(end, closes) - Math.max(start, opens));
    }
  }
  const nightMinutes = Math.min(minutes, Math.round(inNight / MINUTE));
  return { day: minutes - nightMinutes, night: nightMinutes };
}

/** The pay of one hour: the month's pay over the days of the payroll settings and the hours of a working day. */
export function hourRate(
  monthlyPay: Prisma.Decimal,
  dayDivisor: number,
  hoursPerDay: Prisma.Decimal,
): Prisma.Decimal {
  return monthlyPay
    .dividedBy(dayDivisor)
    .dividedBy(hoursPerDay)
    .toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
}

/** What the approved minutes are worth, each part with what its time of day adds. */
export function overtimeAmount(
  minutes: SplitMinutes,
  rate: Prisma.Decimal,
  rules: Pick<PayExtraRules, "dayPercent" | "nightPercent">,
): Prisma.Decimal {
  const part = (count: number, percent: Prisma.Decimal) =>
    rate.times(count).times(percent.plus(100)).dividedBy(6000);
  return part(minutes.day, rules.dayPercent)
    .plus(part(minutes.night, rules.nightPercent))
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/** `month`, `startsMonth` and `endsMonth` are YYYY-MM. */
export function coversMonth(
  allowance: { startsMonth: string; endsMonth: string | null },
  month: string,
): boolean {
  return (
    allowance.startsMonth <= month &&
    (allowance.endsMonth === null || allowance.endsMonth >= month)
  );
}

export function allowanceState(
  allowance: {
    status: string;
    startsMonth: string;
    endsMonth: string | null;
  },
  month: string,
): AllowanceState {
  if (allowance.status === "PENDING") return "WAITING";
  if (allowance.status !== "APPROVED")
    return allowance.status === "REJECTED" ? "REJECTED" : "CANCELLED";
  if (allowance.startsMonth > month) return "UPCOMING";
  return coversMonth(allowance, month) ? "ACTIVE" : "ENDED";
}
