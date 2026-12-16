import { afterEach, describe, expect, it } from 'vitest';
import { claimPendingFor, clearAllPending, clearPending, isDefiniteRefusal, loadPending, pendingKeyFor, staffScope } from './pendingRequest';

describe('pending request keys', () => {
  afterEach(() => window.localStorage.clear());

  it('gives the same key for the same body after a reload, and a new one for another body', () => {
    let n = 0;
    const next = () => `k${++n}`;
    const body = { memberId: 'm1', planId: 'p1', branchId: 'b1' };
    const first = pendingKeyFor('sale.m1', body, { keepBody: true, newKey: next, restore: { step: 2 } });
    // A page reload keeps localStorage, so the retry sends the first key.
    expect(pendingKeyFor('sale.m1', { ...body }, { keepBody: true, newKey: next })).toBe(first);
    expect(loadPending<typeof body>('sale.m1')?.body).toEqual(body);
    expect(pendingKeyFor('sale.m1', { ...body, planId: 'p2' }, { keepBody: true, newKey: next })).not.toBe(first);
  });

  it('does not persist a request body unless the caller explicitly opts in', () => {
    const body = { identityNumber: 'private-value' };
    pendingKeyFor('enroll.u1.b1', body, { newKey: () => 'private' });
    expect(loadPending<typeof body>('enroll.u1.b1')?.body).toBeUndefined();
  });

  it('forgets a cleared or day-old request', () => {
    pendingKeyFor('sale.m2', { a: 1 }, { newKey: () => 'old', now: 1_000 });
    expect(loadPending('sale.m2', 1_000 + 25 * 60 * 60 * 1000)).toBeNull();
    pendingKeyFor('sale.m2', { a: 1 }, { newKey: () => 'k' });
    clearPending('sale.m2');
    expect(loadPending('sale.m2')).toBeNull();
  });

  it('isolates pending requests by staff and clears them when the signed-in user changes or logs out', () => {
    claimPendingFor('staff-a');
    const a = staffScope('staff-a', 'enroll.b1');
    const b = staffScope('staff-b', 'enroll.b1');
    expect(a).not.toBe(b);
    pendingKeyFor(a, { memberId: 'm1' }, { newKey: () => 'staff-a-key' });
    expect(loadPending(a)).not.toBeNull();
    claimPendingFor('staff-b');
    expect(loadPending(a)).toBeNull();
    pendingKeyFor(b, { memberId: 'm2' }, { newKey: () => 'staff-b-key' });
    clearAllPending();
    expect(loadPending(b)).toBeNull();
  });

  it('keeps the key unless the server clearly refused', () => {
    expect(isDefiniteRefusal(400)).toBe(true);
    expect(isDefiniteRefusal(403)).toBe(true);
    expect(isDefiniteRefusal(409)).toBe(false);
    expect(isDefiniteRefusal(500)).toBe(false);
    expect(isDefiniteRefusal(undefined)).toBe(false);
  });
});
