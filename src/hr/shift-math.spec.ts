import { buildDayRows, shiftInstants, templateMinutes, type EventLike, type ShiftLike } from './shift-math';
import { deriveStaffCodeKey, issueStaffCode, verifyStaffCode } from './staff-code';

const TZ = 'Africa/Khartoum'; // UTC+2, no daylight saving
const at = (iso: string) => new Date(iso);
const grace = { lateMinutes: 10, earlyLeaveMinutes: 10 };
const dateOf = (t: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(t);

function shift(id: string, workDate: string, start: number, end: number, extra: Partial<ShiftLike> = {}): ShiftLike {
  return { id, workDate, name: 'Shift ' + id, color: '#123456', ...shiftInstants(workDate, start, end, TZ), breakMinutes: 0, kind: 'STRICT', overtimeAllowed: false, ...extra };
}
const ev = (id: string, type: 'IN' | 'OUT', iso: string): EventLike => ({ id, type, occurredAt: at(iso) });

describe('shift times', () => {
  it('places a shift in the branch time zone and ends an overnight shift the next day', () => {
    const day = shiftInstants('2026-12-17', 15 * 60, 21 * 60 + 30, TZ);
    expect(day.startsAt.toISOString()).toBe('2026-12-17T13:00:00.000Z');
    expect(day.endsAt.toISOString()).toBe('2026-12-17T19:30:00.000Z');
    const night = shiftInstants('2026-12-17', 22 * 60, 6 * 60, TZ);
    expect(night.startsAt.toISOString()).toBe('2026-12-17T20:00:00.000Z');
    expect(night.endsAt.toISOString()).toBe('2026-12-18T04:00:00.000Z');
    expect(templateMinutes(22 * 60, 6 * 60)).toBe(480);
    expect(templateMinutes(7 * 60, 15 * 60)).toBe(480);
  });
});

describe('daily attendance rows', () => {
  const now = at('2026-12-17T21:00:00Z');

  it('counts late arrival past the grace and early leave on a strict shift', () => {
    const s = shift('a', '2026-12-17', 15 * 60, 21 * 60 + 30);
    const rows = buildDayRows([s], [ev('1', 'IN', '2026-12-17T14:42:00Z'), ev('2', 'OUT', '2026-12-17T19:00:00Z')], grace, now, dateOf);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'PRESENT', lateMinutes: 102, earlyLeaveMinutes: 30, overtimeMinutes: 0, workedMinutes: 258 });
  });

  it('forgives lateness inside the grace and never counts it on a flexible shift', () => {
    const strict = shift('a', '2026-12-17', 15 * 60, 21 * 60);
    const inGrace = buildDayRows([strict], [ev('1', 'IN', '2026-12-17T13:09:00Z'), ev('2', 'OUT', '2026-12-17T19:00:00Z')], grace, now, dateOf);
    expect(inGrace[0]).toMatchObject({ lateMinutes: 0, earlyLeaveMinutes: 0 });
    const flexible = shift('b', '2026-12-17', 15 * 60, 21 * 60, { kind: 'FLEXIBLE' });
    const late = buildDayRows([flexible], [ev('1', 'IN', '2026-12-17T15:00:00Z'), ev('2', 'OUT', '2026-12-17T18:00:00Z')], grace, now, dateOf);
    expect(late[0]).toMatchObject({ lateMinutes: 0, earlyLeaveMinutes: 0, workedMinutes: 180 });
  });

  it('counts overtime only where the shift allows it, and takes the break off the hours worked', () => {
    const s = shift('a', '2026-12-17', 7 * 60, 15 * 60, { overtimeAllowed: true, breakMinutes: 30 });
    const rows = buildDayRows([s], [ev('1', 'IN', '2026-12-17T04:56:00Z'), ev('2', 'OUT', '2026-12-17T14:00:00Z')], grace, now, dateOf);
    expect(rows[0]).toMatchObject({ status: 'PRESENT', lateMinutes: 0, overtimeMinutes: 60, workedMinutes: 514 });
  });

  it('tells scheduled, not-in-yet, absent, open and missing clock-out apart', () => {
    const later = shift('later', '2026-12-17', 23 * 60 + 10, 23 * 60 + 40);
    const running = shift('run', '2026-12-17', 22 * 60, 23 * 60);
    const ended = shift('end', '2026-12-17', 7 * 60, 9 * 60);
    expect(buildDayRows([later], [], grace, now, dateOf)[0]?.status).toBe('SCHEDULED');
    expect(buildDayRows([running], [], grace, at('2026-12-17T20:30:00Z'), dateOf)[0]?.status).toBe('NOT_IN_YET');
    expect(buildDayRows([ended], [], grace, now, dateOf)[0]?.status).toBe('ABSENT');
    const open = buildDayRows([running], [ev('1', 'IN', '2026-12-17T20:02:00Z')], grace, at('2026-12-17T20:30:00Z'), dateOf);
    expect(open[0]?.status).toBe('OPEN');
    const forgotten = buildDayRows([ended], [ev('1', 'IN', '2026-12-17T05:00:00Z')], grace, now, dateOf);
    expect(forgotten[0]?.status).toBe('NO_CHECKOUT');
  });

  it('keeps an overnight shift together across midnight', () => {
    const night = shift('n', '2026-12-17', 22 * 60, 6 * 60);
    const rows = buildDayRows([night], [ev('1', 'IN', '2026-12-17T19:58:00Z'), ev('2', 'OUT', '2026-12-18T04:05:00Z')], grace, at('2026-12-18T09:00:00Z'), dateOf);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ workDate: '2026-12-17', status: 'PRESENT', lateMinutes: 0, earlyLeaveMinutes: 0, workedMinutes: 487 });
  });

  it('lists clock-ins outside every shift on their own local day, in any order they arrived', () => {
    const rows = buildDayRows([], [ev('2', 'OUT', '2026-12-17T16:00:00Z'), ev('1', 'IN', '2026-12-17T12:00:00Z')], grace, now, dateOf);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ workDate: '2026-12-17', shift: null, status: 'PRESENT', workedMinutes: 240 });
  });
});

describe('staff attendance code', () => {
  const key = deriveStaffCodeKey('test-secret');

  it('accepts a fresh code and refuses an expired, altered or member code', () => {
    const issued = issueStaffCode(key, 'profile-1', 1_000_000);
    expect(issued.code.startsWith('STF-')).toBe(true);
    expect(verifyStaffCode(key, issued.code, 1_030_000)).toMatchObject({ ok: true, payload: { p: 'profile-1' } });
    expect(verifyStaffCode(key, issued.code, 1_061_000)).toEqual({ ok: false, reason: 'CODE_EXPIRED' });
    expect(verifyStaffCode(key, issued.code.slice(0, -2) + 'xx', 1_030_000)).toEqual({ ok: false, reason: 'INVALID_CODE' });
    expect(verifyStaffCode(deriveStaffCodeKey('other'), issued.code, 1_030_000)).toEqual({ ok: false, reason: 'INVALID_CODE' });
    expect(verifyStaffCode(key, issued.code.slice(4), 1_030_000)).toEqual({ ok: false, reason: 'INVALID_CODE' });
  });
});
