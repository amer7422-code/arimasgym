import { addDays, fromDbDate, toDbDate } from "../common/dates";
import {
  clock,
  localParts,
  overlaps,
  weekdayOf,
} from "../services/booking-time";

// TRN-FILE-01: the plain rules of the trainer's file and schedule, without a database.

export const APPOINTMENT_STATUSES = [
  "PLANNED",
  "DONE",
  "MISSED",
  "CANCELLED",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

// A certificate is shown as ending this many days before its last day.
export const CERTIFICATE_SOON_DAYS = 60;
export type CertificateState = "NO_END" | "VALID" | "SOON" | "EXPIRED";

/** How a certificate stands today. Its last day still counts as valid. */
export function certificateState(
  expiresOn: string | null,
  today: string,
): CertificateState {
  if (!expiresOn) return "NO_END";
  if (expiresOn < today) return "EXPIRED";
  return expiresOn <= addDays(today, CERTIFICATE_SOON_DAYS) ? "SOON" : "VALID";
}

/** The dates of a session that repeats every week, the first one included. */
export function weeklyDates(first: string, weeks: number): string[] {
  return Array.from({ length: weeks }, (_, index) => addDays(first, index * 7));
}

export type Busy = { startsAt: Date; endsAt: Date };
export type DayWindow = { openMinute: number; closeMinute: number };

export type SlotProblem =
  | "PAST"
  | "BRANCH_CLOSED"
  | "OUTSIDE_HOURS"
  | "TRAINER_AWAY"
  | "TRAINER_BUSY"
  | "MEMBER_BUSY";

export type SlotDay = {
  // Null: the branch has no opening hours written, so any time of the day is open.
  windows: readonly DayWindow[] | null;
  closed: boolean;
  away: boolean;
  trainer: readonly Busy[];
  member: readonly Busy[];
};

/** Why a session cannot be planned at this time, or null when it can. */
export function slotProblem(
  slot: { startsAt: Date; endsAt: Date; minute: number; duration: number },
  day: SlotDay,
  now: Date,
): SlotProblem | null {
  if (slot.startsAt.getTime() < now.getTime()) return "PAST";
  if (day.closed) return "BRANCH_CLOSED";
  const end = slot.minute + slot.duration;
  if (
    day.windows &&
    !day.windows.some(
      (open) => open.openMinute <= slot.minute && end <= open.closeMinute,
    )
  )
    return "OUTSIDE_HOURS";
  if (day.away) return "TRAINER_AWAY";
  const taken = (busy: readonly Busy[]) =>
    busy.some((other) =>
      overlaps(slot.startsAt, slot.endsAt, other.startsAt, other.endsAt),
    );
  if (taken(day.trainer)) return "TRAINER_BUSY";
  if (taken(day.member)) return "MEMBER_BUSY";
  return null;
}

export type HourCell = { weekday: number; hour: number; count: number };

/** How many sessions start in each hour of each day of the week, in the branch's own time. */
export function busyHours(
  starts: readonly Date[],
  timezone: string,
): HourCell[] {
  const cells = new Map<string, HourCell>();
  for (const at of starts) {
    const { date, minute } = localParts(at, timezone);
    const weekday = weekdayOf(date);
    const hour = Math.floor(minute / 60);
    const key = `${weekday}:${hour}`;
    const cell = cells.get(key) ?? { weekday, hour, count: 0 };
    cell.count += 1;
    cells.set(key, cell);
  }
  return [...cells.values()].sort(
    (a, b) => a.weekday - b.weekday || a.hour - b.hour,
  );
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (value: string): boolean => MONTH.test(value);

/** The first day of a month and the first day of the one after it. */
export function monthRange(month: string): { first: string; next: string } {
  const first = `${month}-01`;
  const date = toDbDate(first);
  return {
    first,
    next: fromDbDate(
      new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)),
    ),
  };
}

/** The months ending with this one, oldest first. */
export function monthsBack(month: string, count: number): string[] {
  const date = toDbDate(`${month}-01`);
  return Array.from({ length: count }, (_, index) =>
    fromDbDate(
      new Date(
        Date.UTC(
          date.getUTCFullYear(),
          date.getUTCMonth() - (count - 1 - index),
          1,
        ),
      ),
    ).slice(0, 7),
  );
}

/** Part of the whole in percent, rounded; null when there is nothing to divide. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** An instant as the branch's date and clock. */
export function branchClock(
  at: Date,
  timezone: string,
): { date: string; time: string } {
  const { date, minute } = localParts(at, timezone);
  return { date, time: clock(minute) };
}
