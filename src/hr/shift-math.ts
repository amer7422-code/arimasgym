import type { AttendanceEventType, ShiftKind } from '@prisma/client';
import { addDays, localMidnightUtc } from '../common/dates';

// HR-SHIFTS-03: pure rules for shift times and the daily attendance summary, kept apart from the database so they
// can be tested on their own.

const MINUTE = 60_000;
// An event belongs to a shift when it falls from this long before the start to this long after the end.
export const MATCH_BEFORE_MS = 4 * 60 * MINUTE;
export const MATCH_AFTER_MS = 6 * 60 * MINUTE;
// A clock-in without a clock-out this long ago, outside any shift, counts as a missing clock-out.
const OPEN_UNSCHEDULED_MS = 16 * 60 * MINUTE;

// The start and end instants of a shift worked on `workDate` (a local date in `timeZone`). An end at or before the
// start ends on the next day.
export function shiftInstants(workDate: string, startMinute: number, endMinute: number, timeZone: string): { startsAt: Date; endsAt: Date } {
  const startsAt = new Date(localMidnightUtc(workDate, timeZone).getTime() + startMinute * MINUTE);
  const endDate = endMinute <= startMinute ? addDays(workDate, 1) : workDate;
  const endsAt = new Date(localMidnightUtc(endDate, timeZone).getTime() + endMinute * MINUTE);
  return { startsAt, endsAt };
}

// Length of a template in minutes, break not taken off.
export function templateMinutes(startMinute: number, endMinute: number): number {
  return endMinute > startMinute ? endMinute - startMinute : 1440 - startMinute + endMinute;
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

export interface ShiftLike {
  id: string;
  workDate: string;
  name: string;
  color: string;
  startsAt: Date;
  endsAt: Date;
  breakMinutes: number;
  kind: ShiftKind;
  overtimeAllowed: boolean;
}

export interface EventLike {
  id: string;
  type: AttendanceEventType;
  occurredAt: Date;
}

export interface Grace {
  lateMinutes: number;
  earlyLeaveMinutes: number;
}

// SCHEDULED: the shift has not started. NOT_IN_YET: it started and nobody clocked in. ABSENT: it ended with no
// clock-in. OPEN: clocked in, not out yet. NO_CHECKOUT: the shift is long over and there is still no clock-out.
// NO_CHECKIN: clock-outs without any clock-in. PRESENT: clocked in and out.
export type DayStatus = 'SCHEDULED' | 'NOT_IN_YET' | 'ABSENT' | 'OPEN' | 'NO_CHECKOUT' | 'NO_CHECKIN' | 'PRESENT';

export interface DayRow {
  workDate: string;
  shift: ShiftLike | null;
  status: DayStatus;
  firstIn: Date | null;
  lastOut: Date | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  workedMinutes: number;
  events: EventLike[];
}

function minutesBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / MINUTE);
}

// The shift an event belongs to: the closest one whose matching window holds it, or none.
function shiftFor(event: EventLike, shifts: readonly ShiftLike[]): ShiftLike | null {
  let best: ShiftLike | null = null;
  let bestDistance = Infinity;
  const t = event.occurredAt.getTime();
  for (const shift of shifts) {
    const start = shift.startsAt.getTime();
    const end = shift.endsAt.getTime();
    if (t < start - MATCH_BEFORE_MS || t > end + MATCH_AFTER_MS) continue;
    const distance = t < start ? start - t : t > end ? t - end : 0;
    if (distance < bestDistance) {
      best = shift;
      bestDistance = distance;
    }
  }
  return best;
}

// Minutes worked: each clock-in up to the next clock-out, break taken off.
function workedMinutes(events: readonly EventLike[], breakMinutes: number): number {
  let total = 0;
  let openedAt: Date | null = null;
  for (const e of events) {
    if (e.type === 'IN') {
      if (!openedAt) openedAt = e.occurredAt;
    } else if (openedAt) {
      total += minutesBetween(openedAt, e.occurredAt);
      openedAt = null;
    }
  }
  return total > breakMinutes ? total - breakMinutes : total;
}

function summarize(workDate: string, shift: ShiftLike | null, events: EventLike[], grace: Grace, now: Date): DayRow {
  const sorted = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  const firstIn = sorted.find((e) => e.type === 'IN')?.occurredAt ?? null;
  const outs = sorted.filter((e) => e.type === 'OUT' && (!firstIn || e.occurredAt >= firstIn));
  const last = sorted[sorted.length - 1];
  const open = last?.type === 'IN';
  const lastOut = open ? null : (outs[outs.length - 1]?.occurredAt ?? null);
  const row: DayRow = {
    workDate, shift, status: 'PRESENT', firstIn, lastOut, lateMinutes: 0, earlyLeaveMinutes: 0, overtimeMinutes: 0,
    workedMinutes: workedMinutes(sorted, shift?.breakMinutes ?? 0), events: sorted,
  };

  if (!firstIn) {
    if (sorted.length > 0) row.status = 'NO_CHECKIN';
    else if (!shift || now < shift.startsAt) row.status = 'SCHEDULED';
    else if (now < shift.endsAt) row.status = 'NOT_IN_YET';
    else row.status = 'ABSENT';
    return row;
  }

  if (open) {
    const stillDue = shift ? now.getTime() <= shift.endsAt.getTime() + MATCH_AFTER_MS : now.getTime() - (last?.occurredAt.getTime() ?? 0) < OPEN_UNSCHEDULED_MS;
    row.status = stillDue ? 'OPEN' : 'NO_CHECKOUT';
  }

  if (shift) {
    if (shift.kind === 'STRICT') {
      const late = minutesBetween(shift.startsAt, firstIn);
      if (late > grace.lateMinutes) row.lateMinutes = late;
      if (lastOut) {
        const early = minutesBetween(lastOut, shift.endsAt);
        if (early > grace.earlyLeaveMinutes) row.earlyLeaveMinutes = early;
      }
    }
    if (shift.overtimeAllowed && lastOut && lastOut > shift.endsAt) row.overtimeMinutes = minutesBetween(shift.endsAt, lastOut);
  }
  return row;
}

// The day rows of one employee: one per shift, plus one per local day with clock-ins or clock-outs outside every shift.
export function buildDayRows(
  shifts: readonly ShiftLike[],
  events: readonly EventLike[],
  grace: Grace,
  now: Date,
  localDateOf: (instant: Date) => string,
): DayRow[] {
  const byShift = new Map<string, EventLike[]>(shifts.map((s) => [s.id, []]));
  const loose = new Map<string, EventLike[]>();
  for (const event of events) {
    const shift = shiftFor(event, shifts);
    if (shift) byShift.get(shift.id)?.push(event);
    else {
      const date = localDateOf(event.occurredAt);
      loose.set(date, [...(loose.get(date) ?? []), event]);
    }
  }
  const rows = [
    ...shifts.map((s) => summarize(s.workDate, s, byShift.get(s.id) ?? [], grace, now)),
    ...[...loose.entries()].map(([date, list]) => summarize(date, null, list, grace, now)),
  ];
  return rows.sort((a, b) => a.workDate.localeCompare(b.workDate)
    || (a.shift?.startsAt.getTime() ?? a.firstIn?.getTime() ?? 0) - (b.shift?.startsAt.getTime() ?? b.firstIn?.getTime() ?? 0));
}
