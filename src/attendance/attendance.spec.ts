import { toDbDate } from '../common/dates';
import { decideAccess, type DecisionInput } from './decide';
import { deriveQrKey, issueQr, verifyQr } from './qr';

const B1 = 'b1';
const B2 = 'b2';
const sub = (over: Partial<DecisionInput['subscriptions'][number]> = {}): DecisionInput['subscriptions'][number] => ({
  id: 's1',
  status: 'ACTIVE',
  startDate: toDbDate('2026-12-01'),
  endDate: toDbDate('2026-12-31'),
  access: 'HOME_BRANCH',
  allowedBranchIds: [B1],
  remainingSessions: null,
  ...over,
});
const base = (over: Partial<DecisionInput> = {}): DecisionInput => ({
  branchId: B1,
  today: '2026-12-04',
  member: { status: 'ACTIVE' },
  balanceOwed: false,
  allowedRecently: false,
  subscriptions: [sub()],
  ...over,
});

describe('decideAccess', () => {
  it('allows a valid subscription at its branch', () => {
    expect(decideAccess(base())).toEqual({ result: 'ALLOWED', reason: 'OK', subscriptionId: 's1', consumesSession: false });
  });

  it.each([
    ['unknown member', base({ member: null }), 'MEMBER_NOT_FOUND'],
    ['blocked member', base({ member: { status: 'BLOCKED' } }), 'MEMBER_INACTIVE'],
    ['debt (F-37)', base({ balanceOwed: true }), 'OUTSTANDING_BALANCE'],
    ['late instalment (SUB-INST-02)', base({ instalmentLate: true }), 'INSTALMENT_OVERDUE'],
    ['no subscription', base({ subscriptions: [] }), 'NO_VALID_SUBSCRIPTION'],
    ['expired', base({ today: '2027-01-01' }), 'NO_VALID_SUBSCRIPTION'],
    ['not started', base({ today: '2026-11-30' }), 'NO_VALID_SUBSCRIPTION'],
    ['cancelled', base({ subscriptions: [sub({ status: 'CANCELLED' })] }), 'NO_VALID_SUBSCRIPTION'],
    ['frozen', base({ subscriptions: [sub({ status: 'FROZEN' })] }), 'SUBSCRIPTION_FROZEN'],
    ['other branch', base({ branchId: B2 }), 'BRANCH_NOT_ALLOWED'],
    ['no sessions', base({ subscriptions: [sub({ remainingSessions: 0 })] }), 'NO_SESSIONS_LEFT'],
  ])('denies: %s', (_name, input, reason) => {
    expect(decideAccess(input)).toMatchObject({ result: 'DENIED', reason });
  });

  it('treats a repeat scan as allowed without consuming a session', () => {
    expect(decideAccess(base({ allowedRecently: true, balanceOwed: true }))).toEqual({ result: 'ALLOWED', reason: 'DUPLICATE_RECENT' });
  });

  it('lets ALL_BRANCHES and SELECTED_BRANCHES subscriptions in where they apply', () => {
    expect(decideAccess(base({ branchId: B2, subscriptions: [sub({ access: 'ALL_BRANCHES', allowedBranchIds: [] })] })).result).toBe('ALLOWED');
    expect(decideAccess(base({ branchId: B2, subscriptions: [sub({ access: 'SELECTED_BRANCHES', allowedBranchIds: [B1, B2] })] })).result).toBe('ALLOWED');
  });

  it('uses the subscription that ends soonest and flags session use', () => {
    const d = decideAccess(
      base({ subscriptions: [sub({ id: 'late', endDate: toDbDate('2027-03-01') }), sub({ id: 'soon', remainingSessions: 3 })] }),
    );
    expect(d).toEqual({ result: 'ALLOWED', reason: 'OK', subscriptionId: 'soon', consumesSession: true });
  });
});

describe('member QR', () => {
  const key = deriveQrKey('x'.repeat(40));

  it('round-trips within its lifetime', () => {
    const now = Date.UTC(2026, 11, 4, 12);
    const { token } = issueQr(key, 'member-1', now);
    const check = verifyQr(key, token, now + 30_000);
    expect(check.ok && check.payload.m).toBe('member-1');
  });

  it('expires after 60 seconds', () => {
    const now = Date.UTC(2026, 11, 4, 12);
    const { token } = issueQr(key, 'member-1', now);
    expect(verifyQr(key, token, now + 61_000)).toEqual({ ok: false, reason: 'QR_EXPIRED' });
  });

  it('rejects a tampered token or one signed with another key', () => {
    const { token } = issueQr(key, 'member-1');
    const [body, sig] = token.split('.');
    const forgedBody = Buffer.from(JSON.stringify({ m: 'member-2', e: 9999999999, n: 'x' })).toString('base64url');
    expect(verifyQr(key, `${forgedBody}.${sig}`)).toEqual({ ok: false, reason: 'INVALID_QR' });
    expect(verifyQr(deriveQrKey('y'.repeat(40)), token)).toEqual({ ok: false, reason: 'INVALID_QR' });
    expect(verifyQr(key, body)).toEqual({ ok: false, reason: 'INVALID_QR' });
  });
});
