// F-52: is a branch open at a given instant? Pure functions, no database access.
// Times are branch-local. A branch with no weekly hours is open at all times (behaviour before F-52).

export interface OpeningInterval {
  weekday: number; // 0 = Sunday ... 6 = Saturday
  openMinute: number; // 0..1439
  closeMinute: number; // 1..1440, > openMinute
}

export interface ClosureRange {
  startsOn: string; // YYYY-MM-DD, inclusive
  endsOn: string; // YYYY-MM-DD, inclusive
}

export interface LocalClock {
  date: string; // YYYY-MM-DD
  weekday: number;
  minute: number; // minutes since local midnight
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function localClock(timeZone: string, now: Date = new Date()): LocalClock {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: WEEKDAYS[parts.weekday],
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export type OpenState = { open: true } | { open: false; reason: 'CLOSURE' | 'OUTSIDE_HOURS' };

export function branchOpenAt(clock: LocalClock, hours: readonly OpeningInterval[], closures: readonly ClosureRange[]): OpenState {
  if (closures.some((c) => c.startsOn <= clock.date && clock.date <= c.endsOn)) return { open: false, reason: 'CLOSURE' };
  if (hours.length === 0) return { open: true };
  const inside = hours.some((h) => h.weekday === clock.weekday && h.openMinute <= clock.minute && clock.minute < h.closeMinute);
  return inside ? { open: true } : { open: false, reason: 'OUTSIDE_HOURS' };
}

// "HH:MM" <-> minutes. "24:00" is allowed only as a closing time.
export function parseTime(value: string, allowEndOfDay: boolean): number | null {
  const m = /^([01]\d|2[0-4]):([0-5]\d)$/.exec(value);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  if (minutes > 1440 || (minutes === 1440 && !allowEndOfDay)) return null;
  return minutes;
}

export function formatTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// Returns an error message, or null when the week is valid: each interval closes after it opens and
// intervals on the same day do not overlap.
export function validateWeek(intervals: readonly OpeningInterval[]): string | null {
  for (const i of intervals) {
    if (!Number.isInteger(i.weekday) || i.weekday < 0 || i.weekday > 6) return 'weekday must be 0 (Sunday) to 6 (Saturday)';
    if (i.closeMinute <= i.openMinute) return 'closes must be after opens; enter an overnight period as two intervals';
  }
  for (let day = 0; day < 7; day += 1) {
    const sorted = intervals.filter((i) => i.weekday === day).sort((a, b) => a.openMinute - b.openMinute);
    for (let k = 1; k < sorted.length; k += 1) {
      if (sorted[k].openMinute < sorted[k - 1].closeMinute) return `intervals overlap on weekday ${day}`;
    }
  }
  return null;
}
