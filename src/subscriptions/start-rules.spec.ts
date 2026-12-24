import { isNoShowCandidate, lapsedDates, startDateProblem, startedDates, startsOnFirstVisitByDefault, waitingWindow } from './start-rules';

describe('SUB-START-01 start rules', () => {
  const today = '2026-12-24';

  it('keeps the old limits by default: 31 days back and no limit ahead', () => {
    const defaults = { futureMaxDays: null, pastMaxDays: 31 };
    expect(startDateProblem(defaults, '2026-11-23', today, true)).toBeNull();
    expect(startDateProblem(defaults, '2026-11-22', today, true)).toMatch(/31 days back/);
    expect(startDateProblem(defaults, '2027-12-24', today, true)).toBeNull();
  });

  it('limits a chosen start ahead, but not a renewal queued after the current subscription', () => {
    const rules = { futureMaxDays: 7, pastMaxDays: 0 };
    expect(startDateProblem(rules, '2026-12-31', today, true)).toBeNull();
    expect(startDateProblem(rules, '2027-01-01', today, true)).toMatch(/7 days ahead/);
    expect(startDateProblem(rules, '2027-02-01', today, false)).toBeNull();
    expect(startDateProblem(rules, '2026-12-23', today, true)).toMatch(/cannot start in the past/);
    expect(startDateProblem({ futureMaxDays: 0, pastMaxDays: 3 }, '2026-12-25', today, true)).toMatch(/cannot start in the future/);
  });

  it('lets a package follow the settings, or start on the first attendance always or never', () => {
    const on = { firstVisit: true, ptTypeIds: ['pt'] };
    const off = { firstVisit: false, ptTypeIds: ['pt'] };
    expect(startsOnFirstVisitByDefault(off, { firstVisitPolicy: 'INHERIT', typeId: null })).toBe(false);
    expect(startsOnFirstVisitByDefault(on, { firstVisitPolicy: 'INHERIT', typeId: 'gym' })).toBe(true);
    // Personal training keeps its scheduled start unless its package says otherwise.
    expect(startsOnFirstVisitByDefault(on, { firstVisitPolicy: 'INHERIT', typeId: 'pt' })).toBe(false);
    expect(startsOnFirstVisitByDefault(on, { firstVisitPolicy: 'OFF', typeId: 'gym' })).toBe(false);
    expect(startsOnFirstVisitByDefault(off, { firstVisitPolicy: 'ON', typeId: 'pt' })).toBe(true);
  });

  it('waits from the planned start to the last allowed day, and moves the end by the delay', () => {
    expect(waitingWindow('2026-12-26', 30, 7)).toEqual({ startDate: '2026-12-26', firstVisitBy: '2027-01-02', endDate: '2027-01-31' });
    // A first attendance three days late moves the end three days.
    expect(startedDates('2026-12-29', 30)).toEqual({ startDate: '2026-12-29', endDate: '2027-01-27' });
    // Coming on the last allowed day itself ends on the widest end.
    expect(startedDates('2027-01-02', 30).endDate).toBe(waitingWindow('2026-12-26', 30, 7).endDate);
  });

  it('keeps the planned dates, or starts on the last allowed day, when the member never comes', () => {
    expect(lapsedDates('2026-12-26', '2027-01-02', 30, 'KEEP_ORIGINAL')).toEqual({ startDate: '2026-12-26', endDate: '2027-01-24' });
    expect(lapsedDates('2026-12-26', '2027-01-02', 30, 'START_LAST_DAY')).toEqual({ startDate: '2027-01-02', endDate: '2027-01-31' });
  });

  it('looks for no-shows from the step days to two weeks after', () => {
    expect(isNoShowCandidate('2026-12-22', today, 3)).toBe(false);
    expect(isNoShowCandidate('2026-12-21', today, 3)).toBe(true);
    expect(isNoShowCandidate('2026-12-07', today, 3)).toBe(true);
    expect(isNoShowCandidate('2026-12-06', today, 3)).toBe(false);
  });
});
