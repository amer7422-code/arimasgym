import { evaluateServiceUse, type SubscriptionTerms } from '../entitlements/evaluate';
import { readServiceLayout, slotStarts, writeServiceLayout } from './service-layout';

describe('SRV-01 service form layout', () => {
  it('reads an empty object as the full form', () => {
    const layout = readServiceLayout({});
    expect(layout.fields).toEqual({
      category: 'OPTIONAL', description: 'OPTIONAL', image: 'OPTIONAL', sessionMinutes: 'OPTIONAL', bufferMinutes: 'OPTIONAL', capacity: 'OPTIONAL', eligibleGender: 'OPTIONAL',
      bookingSpecialist: 'OPTIONAL', bookingNote: 'OPTIONAL',
    });
    expect(Object.values(layout.buttons).every((b) => b === 'SHOWN')).toBe(true);
    expect(layout.buttons.bookingsDashboardCard).toBe('SHOWN');
    expect(layout.rules).toEqual({ useNoteRequired: false, paymentAtBooking: false, memberAppBooking: false, memberAppCancel: true });
    expect(layout.limits).toEqual({ memberAppDaysAhead: 30, memberAppOpenLimit: 3 });
  });

  it('reads and checks the member app limits (SET-SRV-LIMITS-03)', () => {
    expect(readServiceLayout({ limits: { memberAppDaysAhead: 14, memberAppOpenLimit: 999 } }).limits).toEqual({ memberAppDaysAhead: 14, memberAppOpenLimit: 3 });
    expect(writeServiceLayout({ limits: { memberAppOpenLimit: 5 } }).limits).toEqual({ memberAppDaysAhead: 30, memberAppOpenLimit: 5 });
    expect(() => writeServiceLayout({ limits: { memberAppOpenLimit: 0 } })).toThrow(RangeError);
    expect(() => writeServiceLayout({ limits: { memberAppDaysAhead: 2.5 } })).toThrow(RangeError);
    expect(() => writeServiceLayout({ limits: { anyBranch: 1 } })).toThrow(RangeError);
  });

  it('falls back to defaults for unknown keys and values a field does not allow', () => {
    const layout = readServiceLayout({ fields: { capacity: 'REQUIRED', nope: 'HIDDEN', image: 'HIDDEN' }, buttons: { timesPreview: 'maybe' }, rules: { useNoteRequired: 'yes' } });
    expect(layout.fields.capacity).toBe('OPTIONAL');
    expect(layout.fields.image).toBe('HIDDEN');
    expect(layout.buttons.timesPreview).toBe('SHOWN');
    expect(layout.rules.useNoteRequired).toBe(false);
  });

  it('refuses a key or value the form does not know', () => {
    expect(() => writeServiceLayout({ fields: { nope: 'HIDDEN' } })).toThrow(RangeError);
    expect(() => writeServiceLayout({ fields: { capacity: 'REQUIRED' } })).toThrow(RangeError);
    expect(() => writeServiceLayout({ buttons: { timesPreview: 'ON' } })).toThrow(RangeError);
    expect(() => writeServiceLayout({ rules: { useNoteRequired: 1 } })).toThrow(RangeError);
    expect(writeServiceLayout({ fields: { description: 'REQUIRED' }, buttons: { dashboardCard: 'HIDDEN' }, rules: { useNoteRequired: true } })).toMatchObject({
      fields: { description: 'REQUIRED', category: 'OPTIONAL' },
      buttons: { dashboardCard: 'HIDDEN', timesPreview: 'SHOWN' },
      rules: { useNoteRequired: true },
    });
  });

  it('lays out appointment starts every interval while the session ends inside the window', () => {
    expect(slotStarts(600, 780, 60, null)).toEqual([{ start: 600, end: 660 }, { start: 660, end: 720 }, { start: 720, end: 780 }]);
    expect(slotStarts(600, 720, 30, 45)).toEqual([{ start: 600, end: 645 }, { start: 630, end: 675 }, { start: 660, end: 705 }]);
    expect(slotStarts(600, 600, 30, null)).toEqual([]);
  });
});

describe('SRV-01 evaluateServiceUse (PKG-02 D8, D13)', () => {
  const base: SubscriptionTerms = {
    id: 's1', status: 'ACTIVE', startDate: new Date('2026-12-01T00:00:00Z'), endDate: new Date('2026-12-31T00:00:00Z'),
    access: 'HOME_BRANCH', allowedBranchIds: ['b1'], remainingSessions: null,
  };
  const ctx = { today: '2026-12-17', branchId: 'b1' };

  it('allows a valid, unfrozen subscription at its branch', () => {
    expect(evaluateServiceUse(base, ctx)).toEqual({ granted: true });
  });

  it('refuses in the order: valid today, not frozen, branch, entry sessions', () => {
    expect(evaluateServiceUse({ ...base, endDate: new Date('2026-12-16T00:00:00Z') }, ctx)).toEqual({ granted: false, reason: 'NO_VALID_SUBSCRIPTION' });
    expect(evaluateServiceUse({ ...base, startDate: new Date('2026-12-20T00:00:00Z') }, ctx)).toEqual({ granted: false, reason: 'NO_VALID_SUBSCRIPTION' });
    expect(evaluateServiceUse({ ...base, status: 'CANCELLED' }, ctx)).toEqual({ granted: false, reason: 'NO_VALID_SUBSCRIPTION' });
    expect(evaluateServiceUse({ ...base, status: 'SUSPENDED' }, ctx)).toEqual({ granted: false, reason: 'NO_VALID_SUBSCRIPTION' });
    expect(evaluateServiceUse({ ...base, status: 'FROZEN' }, ctx)).toEqual({ granted: false, reason: 'SUBSCRIPTION_FROZEN' });
    expect(evaluateServiceUse(base, { ...ctx, branchId: 'b2' })).toEqual({ granted: false, reason: 'BRANCH_NOT_ALLOWED' });
    expect(evaluateServiceUse({ ...base, remainingSessions: 0 }, ctx)).toEqual({ granted: false, reason: 'NO_SESSIONS_LEFT' });
    expect(evaluateServiceUse({ ...base, remainingSessions: 3, access: 'ALL_BRANCHES' }, { ...ctx, branchId: 'b9' })).toEqual({ granted: true });
  });
});
