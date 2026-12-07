import { branchOpenAt, formatTime, localClock, parseTime, validateWeek } from './branch-schedule';

const week = [
  { weekday: 0, openMinute: 6 * 60, closeMinute: 23 * 60 }, // Sunday 06:00-23:00
  { weekday: 5, openMinute: 14 * 60, closeMinute: 22 * 60 }, // Friday 14:00-22:00
  { weekday: 6, openMinute: 22 * 60, closeMinute: 1440 }, // Saturday 22:00-24:00
  { weekday: 0, openMinute: 0, closeMinute: 60 }, // Sunday 00:00-01:00 (rest of Saturday night)
];

describe('branch schedule (F-52)', () => {
  it('reads the local date, weekday and minute in the branch time zone', () => {
    // 2026-12-06 is a Sunday. 21:30 UTC is 23:30 in Khartoum (UTC+2) and 03:00 next day in Kolkata (UTC+5:30).
    const at = new Date('2026-12-06T21:30:00Z');
    expect(localClock('Africa/Khartoum', at)).toEqual({ date: '2026-12-06', weekday: 0, minute: 23 * 60 + 30 });
    expect(localClock('Asia/Kolkata', at)).toEqual({ date: '2026-12-07', weekday: 1, minute: 3 * 60 });
  });

  it('is always open with no hours and no closures (behaviour before F-52)', () => {
    expect(branchOpenAt({ date: '2026-12-07', weekday: 1, minute: 3 * 60 }, [], [])).toEqual({ open: true });
  });

  it('opens inside an interval, closes at its end, and is closed on days with no interval', () => {
    expect(branchOpenAt({ date: '2026-12-06', weekday: 0, minute: 6 * 60 }, week, [])).toEqual({ open: true });
    expect(branchOpenAt({ date: '2026-12-06', weekday: 0, minute: 23 * 60 }, week, [])).toEqual({ open: false, reason: 'OUTSIDE_HOURS' });
    expect(branchOpenAt({ date: '2026-12-07', weekday: 1, minute: 12 * 60 }, week, [])).toEqual({ open: false, reason: 'OUTSIDE_HOURS' });
  });

  it('handles an overnight period entered as two intervals', () => {
    expect(branchOpenAt({ date: '2026-12-05', weekday: 6, minute: 23 * 60 + 59 }, week, [])).toEqual({ open: true });
    expect(branchOpenAt({ date: '2026-12-06', weekday: 0, minute: 30 }, week, [])).toEqual({ open: true });
    expect(branchOpenAt({ date: '2026-12-06', weekday: 0, minute: 60 }, week, [])).toEqual({ open: false, reason: 'OUTSIDE_HOURS' });
  });

  it('a closure wins over hours and over an empty schedule, on its first and last day only', () => {
    const closure = [{ startsOn: '2026-12-24', endsOn: '2026-12-26' }];
    expect(branchOpenAt({ date: '2026-12-24', weekday: 4, minute: 600 }, [], closure)).toEqual({ open: false, reason: 'CLOSURE' });
    expect(branchOpenAt({ date: '2026-12-26', weekday: 6, minute: 23 * 60 }, week, closure)).toEqual({ open: false, reason: 'CLOSURE' });
    expect(branchOpenAt({ date: '2026-12-27', weekday: 0, minute: 600 }, week, closure)).toEqual({ open: true });
    expect(branchOpenAt({ date: '2026-12-23', weekday: 3, minute: 600 }, [], closure)).toEqual({ open: true });
  });

  it('parses and formats HH:MM, allowing 24:00 only as a closing time', () => {
    expect(parseTime('06:30', false)).toBe(390);
    expect(parseTime('24:00', true)).toBe(1440);
    expect(parseTime('24:00', false)).toBeNull();
    for (const bad of ['6:30', '24:01', '25:00', '12:60', 'noon']) expect(parseTime(bad, true)).toBeNull();
    expect(formatTime(390)).toBe('06:30');
    expect(formatTime(1440)).toBe('24:00');
  });

  it('rejects reversed, out-of-range and overlapping intervals', () => {
    expect(validateWeek(week)).toBeNull();
    expect(validateWeek([{ weekday: 1, openMinute: 600, closeMinute: 600 }])).toContain('after opens');
    expect(validateWeek([{ weekday: 7, openMinute: 0, closeMinute: 60 }])).toContain('weekday');
    expect(validateWeek([
      { weekday: 2, openMinute: 600, closeMinute: 720 },
      { weekday: 2, openMinute: 700, closeMinute: 800 },
    ])).toContain('overlap');
    expect(validateWeek([
      { weekday: 2, openMinute: 600, closeMinute: 720 },
      { weekday: 2, openMinute: 720, closeMinute: 800 },
    ])).toBeNull();
  });
});
