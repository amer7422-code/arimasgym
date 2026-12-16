import { afterEach, describe, expect, it } from 'vitest';
import {
  claimPendingFor,
  clearAllPending,
  clearPending,
  isDefiniteRefusal,
  isSameRequest,
  loadPending,
  pendingKeyFor,
  staffScope,
} from './pendingRequest';

describe('pending request keys', () => {
  afterEach(() => window.localStorage.clear());

  it('gives the same key for the same body after a reload, and a new one for another body', () => {
    let n = 0;
    const next = () => `k${++n}`;
    const scope = staffScope('u1', 'sale.m1');
    const body = { memberId: 'm1', planId: 'p1', branchId: 'b1' };
    const first = pendingKeyFor(scope, body, { newKey: next, keepBody: true });
    // A page reload keeps localStorage, so the retry sends the first key.
    expect(pendingKeyFor(scope, { ...body }, { newKey: next, keepBody: true })).toBe(first);
    expect(loadPending<typeof body>(scope)?.body).toEqual(body);
    expect(isSameRequest(loadPending(scope), body)).toBe(true);
    expect(pendingKeyFor(scope, { ...body, planId: 'p2' }, { newKey: next })).not.toBe(first);
  });

  it('does not show one staff member the request another one left', () => {
    pendingKeyFor(staffScope('u1', 'enroll.b1'), { a: 1 }, { newKey: () => 'k1', restore: { step: 2 } });
    expect(loadPending(staffScope('u2', 'enroll.b1'))).toBeNull();
    expect(loadPending(staffScope('u1', 'enroll.b1'))?.key).toBe('k1');
    // Nobody signed in: nothing is kept or read.
    expect(staffScope(undefined, 'enroll.b1')).toBeNull();
    expect(pendingKeyFor(null, { a: 1 }, { newKey: () => 'fresh' })).toBe('fresh');
    expect(loadPending(null)).toBeNull();
  });

  it('keeps no identity or contact data unless the caller asks for the body', () => {
    const registration = { member: { fullName: 'سارة', identityNumber: '12345678', guardianPhone: '+249900000000' } };
    const scope = staffScope('u1', 'enroll.b1');
    pendingKeyFor(scope, registration, { newKey: () => 'k', restore: { fullName: 'سارة' } });
    const stored = Object.keys(window.localStorage).map((key) => window.localStorage.getItem(key)).join('');
    expect(stored).not.toContain('12345678');
    expect(stored).not.toContain('+249900000000');
    expect(loadPending(scope)?.body).toBeUndefined();
    expect(isSameRequest(loadPending(scope), registration)).toBe(true);
  });

  it('forgets a cleared, day-old or logged-out request', () => {
    const scope = staffScope('u1', 'sale.m2');
    pendingKeyFor(scope, { a: 1 }, { newKey: () => 'old', now: 1_000 });
    expect(loadPending(scope, 1_000 + 25 * 60 * 60 * 1000)).toBeNull();
    pendingKeyFor(scope, { a: 1 }, { newKey: () => 'k' });
    clearPending(scope);
    expect(loadPending(scope)).toBeNull();
    pendingKeyFor(staffScope('u1', 'sale.m3'), { a: 1 }, { newKey: () => 'k' });
    window.localStorage.setItem('other.setting', 'stays');
    clearAllPending();
    expect(loadPending(staffScope('u1', 'sale.m3'))).toBeNull();
    expect(window.localStorage.getItem('other.setting')).toBe('stays');
  });

  it('clears kept requests when a different person signs in on this browser', () => {
    claimPendingFor('u1');
    pendingKeyFor(staffScope('u1', 'sale.m4'), { a: 1 }, { newKey: () => 'k' });
    claimPendingFor('u1');
    expect(loadPending(staffScope('u1', 'sale.m4'))?.key).toBe('k');
    claimPendingFor('u2');
    expect(loadPending(staffScope('u1', 'sale.m4'))).toBeNull();
  });

  it('keeps the key unless the server clearly refused', () => {
    expect(isDefiniteRefusal(400)).toBe(true);
    expect(isDefiniteRefusal(403)).toBe(true);
    expect(isDefiniteRefusal(409)).toBe(false);
    expect(isDefiniteRefusal(500)).toBe(false);
    expect(isDefiniteRefusal(undefined)).toBe(false);
  });
});
