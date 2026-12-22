import { AttendanceAnalyticsService } from './attendance-analytics.service';
import type { StaffContext } from '../auth/staff-scope';

const branch = { id: 'branch-1', name: 'Test branch', timezone: 'UTC' };
const decision = (id: string, gender: 'MALE' | 'FEMALE' | null, index: number) => ({
  memberId: id,
  leadId: null,
  result: 'ALLOWED',
  reason: 'OK',
  method: 'QR',
  decidedAt: new Date(Date.UTC(2026, 11, 19, 8, index)),
  member: { id, gender },
});

type DecisionFixture = Omit<ReturnType<typeof decision>, 'memberId' | 'leadId' | 'member'> & {
  memberId: string | null;
  leadId: string | null;
  member: { id: string; gender: 'MALE' | 'FEMALE' | null } | null;
};

function serviceWith(decisions: DecisionFixture[]) {
  const prisma = {
    accessDecision: { findMany: jest.fn().mockResolvedValue(decisions) },
    branch: { findUnique: jest.fn().mockResolvedValue(branch), findMany: jest.fn().mockResolvedValue([branch]) },
  };
  return new AttendanceAnalyticsService(prisma as never);
}

const staff: StaffContext = {
  userId: 'test-user',
  roles: [],
  permissions: new Set(),
  branchScope: { kind: 'all' },
  grants: [],
};
const baseQuery = { branchId: branch.id, from: '2026-12-19', to: '2026-12-19' };

describe('AttendanceAnalyticsService privacy suppression', () => {
  it('suppresses every member metric for a gender-filtered cohort smaller than five', async () => {
    const decisions = [
      ...Array.from({ length: 4 }, (_, index) => decision(`male-${index}`, 'MALE', index)),
      { ...decision('guest-placeholder', null, 10), memberId: null, leadId: 'lead-1' },
    ];
    const report = await serviceWith(decisions).branchReport(staff, { ...baseQuery, gender: 'MALE' });

    expect(report.privacySuppressed).toBe(true);
    expect(report.totals).toMatchObject({
      successfulVisits: null,
      uniqueMembers: null,
      averageVisitsPerMember: null,
      deniedAttempts: null,
      guestVisits: null,
      guestDeniedAttempts: null,
    });
    expect(report.trends[0]).toMatchObject({
      successfulVisits: null,
      uniqueMembers: null,
      deniedAttempts: null,
      guestVisits: null,
      guestDeniedAttempts: null,
      privacySuppressed: true,
    });
  });

  it('suppresses a cohort with fewer than five successful unique members even when five were seen', async () => {
    const decisions = Array.from({ length: 5 }, (_, index) => decision(`male-${index}`, 'MALE', index));
    decisions[4] = { ...decisions[4], result: 'DENIED', reason: 'NO_VALID_SUBSCRIPTION' };
    const report = await serviceWith(decisions).branchReport(staff, { ...baseQuery, gender: 'MALE' });

    expect(report.privacySuppressed).toBe(true);
    expect(report.totals.successfulVisits).toBeNull();
    expect(report.trends[0].privacySuppressed).toBe(true);
  });

  it('uses complementary suppression when exactly one gender bucket is below five', async () => {
    const decisions = [
      ...Array.from({ length: 6 }, (_, index) => decision(`male-${index}`, 'MALE', index)),
      ...Array.from({ length: 5 }, (_, index) => decision(`female-${index}`, 'FEMALE', index + 10)),
      decision('unspecified-1', null, 20),
    ];
    const report = await serviceWith(decisions).branchReport(staff, baseQuery);
    const buckets = Object.fromEntries(report.genderDistribution.map((bucket) => [bucket.gender, bucket]));

    expect(report.privacySuppressed).toBe(false);
    expect(buckets.MALE).toMatchObject({ members: 6, suppressed: false });
    expect(buckets.FEMALE).toMatchObject({ members: null, visits: null, suppressed: true });
    expect(buckets.UNSPECIFIED).toMatchObject({ members: null, visits: null, suppressed: true });
  });

  it('applies the cohort threshold to period comparison, branch comparison and export', async () => {
    const decisions = Array.from({ length: 3 }, (_, index) => decision(`female-${index}`, 'FEMALE', index));
    const analytics = serviceWith(decisions);
    const query = { ...baseQuery, gender: 'FEMALE' as const };
    const comparison = await analytics.comparePeriods(staff, {
      ...query, compareFrom: '2026-12-01', compareTo: '2026-12-01',
    });
    expect(comparison.changes.successfulVisits).toMatchObject({ current: null, previous: null, suppressed: true });
    expect(comparison.changes.guestVisits).toMatchObject({ current: null, previous: null, suppressed: true });
    expect(comparison.changes.guestDeniedAttempts).toMatchObject({ current: null, previous: null, suppressed: true });

    const branches = await analytics.branchComparison(query);
    expect(branches.branches[0].privacySuppressed).toBe(true);

    const report = await analytics.exportReport(staff, { ...query, format: 'CSV' });
    expect(report.report.privacySuppressed).toBe(true);
    expect(report.report.totals.successfulVisits).toBeNull();
    expect(report.report.totals.guestVisits).toBeNull();
    expect(report.report.totals.guestDeniedAttempts).toBeNull();
  });

  it('never includes guest metrics in gender-filtered analytics, even when the member cohort is large', async () => {
    const decisions = [
      ...Array.from({ length: 5 }, (_, index) => decision(`male-${index}`, 'MALE', index)),
      { ...decision('guest-allowed', null, 10), memberId: null, leadId: 'lead-1' },
      { ...decision('guest-denied', null, 11), memberId: null, leadId: 'lead-2', result: 'DENIED', reason: 'NO_VALID_SUBSCRIPTION' },
    ];
    const report = await serviceWith(decisions).branchReport(staff, { ...baseQuery, gender: 'MALE' });

    expect(report.privacySuppressed).toBe(false);
    expect(report.totals.successfulVisits).toBe(5);
    expect(report.totals.guestVisits).toBeNull();
    expect(report.totals.guestDeniedAttempts).toBeNull();
    expect(report.trends[0].guestVisits).toBeNull();
    expect(report.trends[0].guestDeniedAttempts).toBeNull();
  });
});
