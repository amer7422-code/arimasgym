import { toDbDate } from '../common/dates';

// SRV-02: branch-local wall times <-> instants. Bookings are stored as instants; the screens work in the branch's
// local date and minute of the day, like opening hours.

function offsetAt(t: number, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
}

// The instant of `minute` minutes after local midnight on `date` in `timeZone` (half-hour zones and DST included).
export function localTimeUtc(date: string, minute: number, timeZone: string): Date {
  const wall = toDbDate(date).getTime() + minute * 60_000;
  const first = wall - offsetAt(wall, timeZone);
  return new Date(wall - offsetAt(first, timeZone));
}

// The branch-local date and minute of the day of an instant.
export function localParts(instant: Date, timeZone: string): { date: string; minute: number } {
  const local = new Date(instant.getTime() + offsetAt(instant.getTime(), timeZone));
  return { date: local.toISOString().slice(0, 10), minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

// 0 = Sunday ... 6 = Saturday, as in branch opening hours.
export function weekdayOf(date: string): number {
  return toDbDate(date).getUTCDay();
}

export function clock(minute: number): string {
  return `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

// Two ranges [aStart, aEnd) and [bStart, bEnd) share a moment.
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}
