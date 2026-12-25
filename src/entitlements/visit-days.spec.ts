import { addMonthsWithin, visitDaysProblem, visitDaysUsage, visitDaysWindow, type VisitDaysTerms } from './visit-days';

// PKG-DAYS-01: attendance days per week, per month or over the subscription, each day counted once.

const terms = (over: Partial<VisitDaysTerms> = {}): VisitDaysTerms => ({ id: 's1', startDate: '2026-01-20', endDate: '2026-03-20', limit: 3, period: 'WEEK', ...over });

describe('visitDaysWindow', () => {
  it('runs weeks from the start date', () => {
    expect(visitDaysWindow('WEEK', '2026-01-20', '2026-01-20')).toEqual({ from: '2026-01-20', next: '2026-01-27' });
    expect(visitDaysWindow('WEEK', '2026-01-20', '2026-01-26')).toEqual({ from: '2026-01-20', next: '2026-01-27' });
    expect(visitDaysWindow('WEEK', '2026-01-20', '2026-01-27')).toEqual({ from: '2026-01-27', next: '2026-02-03' });
  });

  it('runs months from the start date, across the year', () => {
    expect(visitDaysWindow('MONTH', '2026-12-20', '2027-01-19')).toEqual({ from: '2026-12-20', next: '2027-01-20' });
    expect(visitDaysWindow('MONTH', '2026-12-20', '2027-01-20')).toEqual({ from: '2027-01-20', next: '2027-02-20' });
  });

  it('keeps a start on the 31st inside shorter months', () => {
    expect(addMonthsWithin('2026-01-31', 1)).toBe('2026-02-28');
    expect(visitDaysWindow('MONTH', '2026-01-31', '2026-02-27')).toEqual({ from: '2026-01-31', next: '2026-02-28' });
    expect(visitDaysWindow('MONTH', '2026-01-31', '2026-02-28')).toEqual({ from: '2026-02-28', next: '2026-03-31' });
    expect(visitDaysWindow('MONTH', '2026-01-31', '2026-03-30')).toEqual({ from: '2026-02-28', next: '2026-03-31' });
  });

  it('gives the first week before the subscription starts', () => {
    expect(visitDaysWindow('WEEK', '2026-01-20', '2026-01-10')).toEqual({ from: '2026-01-20', next: '2026-01-27' });
  });
});

describe('visitDaysUsage', () => {
  it('counts only the days of the current week', () => {
    const usage = visitDaysUsage(terms(), ['2026-01-20', '2026-01-22', '2026-01-28'], '2026-01-28');
    expect(usage).toEqual({ limit: 3, period: 'WEEK', used: 1, left: 2, countedToday: true, renewsOn: '2026-02-03' });
  });

  it('reaches zero and says when the next week starts', () => {
    const usage = visitDaysUsage(terms(), ['2026-01-20', '2026-01-21', '2026-01-22'], '2026-01-23');
    expect(usage).toMatchObject({ used: 3, left: 0, countedToday: false, renewsOn: '2026-01-27' });
  });

  it('counts every day of the subscription and never renews', () => {
    const usage = visitDaysUsage(terms({ period: 'SUBSCRIPTION', limit: 2 }), ['2026-01-20', '2026-02-22', '2026-03-01'], '2026-03-02');
    expect(usage).toMatchObject({ used: 3, left: 0, renewsOn: null });
  });

  it('does not name a next month that starts after the subscription ends', () => {
    expect(visitDaysUsage(terms({ period: 'MONTH', endDate: '2026-02-18' }), [], '2026-01-25').renewsOn).toBeNull();
  });
});

describe('visitDaysProblem', () => {
  it.each([
    ['no limit', null, null],
    ['three days a week', 3, 'WEEK'],
    ['twelve days a month', 12, 'MONTH'],
    ['as many days as the package lasts', 30, 'SUBSCRIPTION'],
  ] as const)('accepts %s', (_name, limit, period) => {
    expect(visitDaysProblem(limit, period, 30)).toBeNull();
  });

  it.each([
    ['a limit without a period', 3, null],
    ['a period without a limit', null, 'WEEK'],
    ['eight days a week', 8, 'WEEK'],
    ['thirty-two days a month', 32, 'MONTH'],
    ['more days than the package lasts', 31, 'SUBSCRIPTION'],
    ['zero days', 0, 'WEEK'],
  ] as const)('refuses %s', (_name, limit, period) => {
    expect(visitDaysProblem(limit, period, 30)).toEqual(expect.any(String));
  });
});
