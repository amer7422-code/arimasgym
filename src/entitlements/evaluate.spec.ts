import type { AccessReason, BranchAccess, MemberStatus, SubscriptionStatus } from '@prisma/client';
import { decideAccess, type DecisionInput } from '../attendance/decide';
import { toDbDate } from '../common/dates';
import { allowsBranch, subscriptionState } from '../subscriptions/state';
import { evaluateEntitlement, type SubscriptionTerms } from './evaluate';

const B1 = 'b1';
const B2 = 'b2';
const TODAY = '2026-12-04';
const terms = (over: Partial<SubscriptionTerms> = {}): SubscriptionTerms => ({
  id: 's1',
  status: 'ACTIVE',
  startDate: toDbDate('2026-12-01'),
  endDate: toDbDate('2026-12-31'),
  access: 'HOME_BRANCH',
  allowedBranchIds: [B1],
  remainingSessions: null,
  ...over,
});
const ctx = { today: TODAY, branchId: B1 };

describe('evaluateEntitlement: ENTER_BRANCH', () => {
  it('grants a valid subscription at its branch, without consuming a session when unlimited', () => {
    expect(evaluateEntitlement([terms()], 'ENTER_BRANCH', ctx)).toEqual({ granted: true, subscriptionId: 's1', consumesSession: false });
  });

  it('consumes a session from a session pack', () => {
    expect(evaluateEntitlement([terms({ remainingSessions: 3 })], 'ENTER_BRANCH', ctx)).toEqual({ granted: true, subscriptionId: 's1', consumesSession: true });
  });

  it('fails closed when a saved enforcement switch has no enabled schedule', () => {
    const invalid = terms({ attendanceDays: [1], attendanceDaysEnabled: false, attendanceDaysEnforced: true });
    expect(evaluateEntitlement([invalid], 'ENTER_BRANCH', { ...ctx, weekday: 1, minute: 600 })).toMatchObject({ granted: false, reason: 'OUTSIDE_ALLOWED_TIME' });
  });

  it('fails closed for malformed saved attendance windows', () => {
    const malformed = terms({ attendanceTimesEnabled: true, attendanceTimesEnforced: true, accessWindows: [null] });
    expect(evaluateEntitlement([malformed], 'ENTER_BRANCH', { ...ctx, weekday: 1, minute: 600 })).toMatchObject({ granted: false, reason: 'OUTSIDE_ALLOWED_TIME' });
  });

  it('enforces configured attendance weekdays and times', () => {
    const byDay = terms({ attendanceDays: [1, 3, 5], attendanceDaysEnabled: true, attendanceDaysEnforced: true });
    expect(evaluateEntitlement([byDay], 'ENTER_BRANCH', { ...ctx, weekday: 2, minute: 600 })).toMatchObject({ granted: false, reason: 'OUTSIDE_ALLOWED_TIME' });
    expect(evaluateEntitlement([byDay], 'ENTER_BRANCH', { ...ctx, weekday: 3, minute: 600 })).toMatchObject({ granted: true });
    const byTime = terms({ attendanceTimesEnabled: true, attendanceTimesEnforced: true, accessWindows: [{ weekday: 5, openMinute: 480, closeMinute: 720 }] });
    expect(evaluateEntitlement([byTime], 'ENTER_BRANCH', { ...ctx, weekday: 5, minute: 479 })).toMatchObject({ granted: false, reason: 'OUTSIDE_ALLOWED_TIME' });
    expect(evaluateEntitlement([byTime], 'ENTER_BRANCH', { ...ctx, weekday: 5, minute: 480 })).toMatchObject({ granted: true });
  });

  it.each<[string, SubscriptionTerms[], string]>([
    ['nothing bought', [], 'NO_VALID_SUBSCRIPTION'],
    ['expired', [terms({ endDate: toDbDate('2026-12-03') })], 'NO_VALID_SUBSCRIPTION'],
    ['not started', [terms({ startDate: toDbDate('2026-12-05') })], 'NO_VALID_SUBSCRIPTION'],
    ['cancelled', [terms({ status: 'CANCELLED' })], 'NO_VALID_SUBSCRIPTION'],
    ['suspended', [terms({ status: 'SUSPENDED' })], 'NO_VALID_SUBSCRIPTION'],
    ['frozen', [terms({ status: 'FROZEN' })], 'SUBSCRIPTION_FROZEN'],
    ['other branch', [terms({ allowedBranchIds: [B2] })], 'BRANCH_NOT_ALLOWED'],
    ['no sessions left', [terms({ remainingSessions: 0 })], 'NO_SESSIONS_LEFT'],
  ])('denies when %s', (_label, subs, reason) => {
    expect(evaluateEntitlement(subs, 'ENTER_BRANCH', ctx)).toMatchObject({ granted: false, reason });
  });

  // PKG-DAYS-01: attendance days used in the current week, month or subscription.
  it('refuses a new day once the attendance days are used, and lets the same day in again', () => {
    const used = terms({ visitDays: { left: 0, countedToday: false } });
    expect(evaluateEntitlement([used], 'ENTER_BRANCH', ctx)).toEqual({ granted: false, reason: 'VISIT_DAYS_USED', subscriptionId: 's1' });
    const again = terms({ visitDays: { left: 0, countedToday: true } });
    expect(evaluateEntitlement([again], 'ENTER_BRANCH', ctx)).toMatchObject({ granted: true, subscriptionId: 's1' });
    const other = terms({ id: 'other', endDate: toDbDate('2027-01-31') });
    expect(evaluateEntitlement([used, other], 'ENTER_BRANCH', ctx)).toMatchObject({ granted: true, subscriptionId: 'other' });
  });

  it('uses the qualifying subscription that ends soonest', () => {
    const later = terms({ id: 'later', endDate: toDbDate('2027-01-31') });
    const sooner = terms({ id: 'sooner', endDate: toDbDate('2026-12-20'), remainingSessions: 2 });
    expect(evaluateEntitlement([later, sooner], 'ENTER_BRANCH', ctx)).toEqual({ granted: true, subscriptionId: 'sooner', consumesSession: true });
  });

  it('skips a used-up pack in favour of another valid subscription', () => {
    const empty = terms({ id: 'empty', endDate: toDbDate('2026-12-10'), remainingSessions: 0 });
    const open = terms({ id: 'open' });
    expect(evaluateEntitlement([empty, open], 'ENTER_BRANCH', ctx)).toEqual({ granted: true, subscriptionId: 'open', consumesSession: false });
  });
});

// The door rules as they were before evaluateEntitlement was extracted (commit cdee098),
// kept as a fixed reference. decideAccess must answer exactly the same for every case.
function legacyDecideAccess(input: DecisionInput) {
  if (!input.member) return { result: 'DENIED', reason: 'MEMBER_NOT_FOUND' };
  if (input.member.status !== 'ACTIVE') return { result: 'DENIED', reason: 'MEMBER_INACTIVE' };
  if (input.allowedRecently) return { result: 'ALLOWED', reason: 'DUPLICATE_RECENT' };
  if (input.balanceOwed) return { result: 'DENIED', reason: 'OUTSTANDING_BALANCE' };
  const inDates = input.subscriptions.filter((s) => {
    const state = subscriptionState(s, input.today);
    return state === 'ACTIVE' || state === 'FROZEN';
  });
  if (inDates.length === 0) return { result: 'DENIED', reason: 'NO_VALID_SUBSCRIPTION' };
  const unfrozen = inDates.filter((s) => s.status !== 'FROZEN');
  if (unfrozen.length === 0) return { result: 'DENIED', reason: 'SUBSCRIPTION_FROZEN', subscriptionId: inDates[0].id };
  const here = unfrozen.filter((s) => allowsBranch(s, input.branchId));
  if (here.length === 0) return { result: 'DENIED', reason: 'BRANCH_NOT_ALLOWED', subscriptionId: unfrozen[0].id };
  const usable = here
    .filter((s) => s.remainingSessions === null || s.remainingSessions > 0)
    .sort((a, b) => a.endDate.getTime() - b.endDate.getTime());
  if (usable.length === 0) return { result: 'DENIED', reason: 'NO_SESSIONS_LEFT', subscriptionId: here[0].id };
  const chosen = usable[0];
  return { result: 'ALLOWED', reason: 'OK' as AccessReason, subscriptionId: chosen.id, consumesSession: chosen.remainingSessions !== null };
}

describe('decideAccess after the extraction', () => {
  // Every combination of the fields the rules read, for one and for two subscriptions.
  const statuses: SubscriptionStatus[] = ['ACTIVE', 'FROZEN', 'CANCELLED'];
  const windows: [string, string][] = [
    ['2026-12-01', '2026-12-31'], // current
    ['2026-12-01', '2026-12-04'], // ends today
    ['2026-11-01', '2026-12-03'], // expired
    ['2026-12-05', '2027-01-04'], // not started
  ];
  const accesses: [BranchAccess, string[]][] = [
    ['HOME_BRANCH', [B1]],
    ['HOME_BRANCH', [B2]],
    ['SELECTED_BRANCHES', [B1, B2]],
    ['ALL_BRANCHES', []],
  ];
  const sessions: (number | null)[] = [null, 0, 1];

  const variants: SubscriptionTerms[] = [];
  for (const status of statuses)
    for (const [start, end] of windows)
      for (const [access, allowedBranchIds] of accesses)
        for (const remainingSessions of sessions)
          variants.push(terms({ id: `v${variants.length}`, status, startDate: toDbDate(start), endDate: toDbDate(end), access, allowedBranchIds, remainingSessions }));

  const members: ({ status: MemberStatus } | null)[] = [null, { status: 'ACTIVE' }, { status: 'BLOCKED' }, { status: 'INACTIVE' }];
  const flags = [false, true];

  it('gives the same answer as the previous rules for every combination', () => {
    const cases: DecisionInput[] = [];
    for (const member of members)
      for (const balanceOwed of flags)
        for (const allowedRecently of flags) {
          cases.push({ branchId: B1, today: TODAY, member, balanceOwed, allowedRecently, subscriptions: [] });
          for (const v of variants) cases.push({ branchId: B1, today: TODAY, member, balanceOwed, allowedRecently, subscriptions: [v] });
        }
    // Pairs of subscriptions with an active member and no other blockers: the part where
    // choosing between subscriptions matters.
    for (const a of variants)
      for (const b of variants) cases.push({ branchId: B1, today: TODAY, member: { status: 'ACTIVE' }, balanceOwed: false, allowedRecently: false, subscriptions: [a, b] });

    let mismatches = 0;
    for (const input of cases) {
      if (JSON.stringify(decideAccess(input)) !== JSON.stringify(legacyDecideAccess(input))) mismatches += 1;
    }
    expect(cases.length).toBeGreaterThan(20000);
    expect(mismatches).toBe(0);
  });
});
