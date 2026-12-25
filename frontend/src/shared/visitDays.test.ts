import { describe, expect, it } from 'vitest';
import { mostVisitDays, visitDaysLimitText, visitDaysUsedText, type VisitDays } from './visitDays';

const days = (over: Partial<VisitDays> = {}): VisitDays => ({ limit: 3, period: 'WEEK', used: 2, left: 1, countedToday: false, renewsOn: '2026-01-27', ...over });

describe('attendance-day words (PKG-DAYS-01)', () => {
  it('names the limit of a package', () => {
    expect(visitDaysLimitText(3, 'WEEK', false)).toBe('Attendance days per week: 3');
    expect(visitDaysLimitText(3, 'MONTH', true)).toContain('أيام الحضور في الشهر');
  });

  it('says how many days are used and when they renew', () => {
    expect(visitDaysUsedText(days(), false)).toBe('Attendance days this week: 2 of 3 · renews 2026-01-27');
    expect(visitDaysUsedText(days(), true, () => '27 يناير')).toContain('تتجدد 27 يناير');
  });

  it('names no renewal over the whole subscription', () => {
    expect(visitDaysUsedText(days({ period: 'SUBSCRIPTION', renewsOn: null }), false)).toBe('Attendance days over the subscription: 2 of 3');
  });

  it('caps the limit by the period', () => {
    expect([mostVisitDays('WEEK', 90), mostVisitDays('MONTH', 90), mostVisitDays('SUBSCRIPTION', 90)]).toEqual([7, 31, 90]);
  });
});
