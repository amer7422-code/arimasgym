import { describe, expect, it } from 'vitest';
import { actionPath, linkRoute, needsIdempotencyKey } from './approvalTypes';

// APPROVALS-01: the center calls each feature's own routes and opens its own screens.
describe('approvals center routes', () => {
  it('sends each decision to the route of its own feature', () => {
    expect(actionPath({ type: 'SUBSCRIPTION_TRANSFER', id: 't-1' }, 'withdraw')).toBe('/subscriptions/transfer-requests/t-1/cancel');
    expect(actionPath({ type: 'SUBSCRIPTION_CANCEL', id: 'c-1' }, 'approve')).toBe('/subscriptions/cancel-requests/c-1/approve');
    expect(actionPath({ type: 'LEAVE', id: 'l-1' }, 'reject')).toBe('/hr/leaves/l-1/reject');
    expect(actionPath({ type: 'ATTENDANCE_CORRECTION', id: 'a-1' }, 'approve')).toBe('/hr/attendance/corrections/a-1/approve');
    expect(actionPath({ type: 'LEAVE', id: 'l-1' }, 'withdraw')).toBeNull();
    expect(actionPath({ type: 'CONTRACT', id: 'v-1' }, 'approve')).toBeNull();
    expect(actionPath({ type: 'PAYROLL', id: 'p-1' }, 'approve')).toBeNull();
    expect(actionPath({ type: 'INVITE_OVERRIDE', id: 'i-1' }, 'withdraw')).toBe('/leads/invite-override-requests/i-1/withdraw');
    expect(actionPath({ type: 'EXPENSE', id: 'e-1' }, 'approve')).toBe('/expenses/e-1/approve');
    expect(needsIdempotencyKey({ type: 'EXPENSE' }, 'approve')).toBe(true);
    expect(linkRoute({ kind: 'expenses' })).toBe('#/finance/expenses');
    // ACC-02.
    expect(actionPath({ type: 'JOURNAL', id: 'j-1' }, 'withdraw')).toBe('/accounting/journals/j-1/withdraw');
    expect(needsIdempotencyKey({ type: 'JOURNAL' }, 'approve')).toBe(true);
    expect(linkRoute({ kind: 'accounting' })).toBe('#/finance/accounting');
    // ADV-01: approving moves no money; paying is on the page.
    expect(actionPath({ type: 'SALARY_ADVANCE', id: 's-1' }, 'withdraw')).toBe('/advances/s-1/withdraw');
    expect(needsIdempotencyKey({ type: 'SALARY_ADVANCE' }, 'approve')).toBe(false);
    expect(linkRoute({ kind: 'advances' })).toBe('#/advances');
    // PAY-EXTRAS-01: overtime that waits is named by its shift; an allowance opens its own part of the same page.
    expect(actionPath({ type: 'OVERTIME', id: 'sh-1' }, 'approve')).toBe('/overtime/shifts/sh-1/approve');
    expect(actionPath({ type: 'OVERTIME', id: 'sh-1' }, 'withdraw')).toBeNull();
    expect(actionPath({ type: 'ALLOWANCE', id: 'al-1' }, 'withdraw')).toBe('/allowances/al-1/withdraw');
    expect(linkRoute({ kind: 'overtime' })).toBe('#/hr/pay-extras');
    expect(linkRoute({ kind: 'allowances' })).toBe('#/hr/pay-extras/allowances');
    // SHIFT-SWAP-01: whoever asked withdraws on the page itself.
    expect(actionPath({ type: 'SHIFT_SWAP', id: 'w-1' }, 'approve')).toBe('/hr/shift-swaps/w-1/approve');
    expect(actionPath({ type: 'TIME_PERMIT', id: 'p-1' }, 'reject')).toBe('/hr/time-permits/p-1/reject');
    expect(actionPath({ type: 'SHIFT_SWAP', id: 'w-1' }, 'withdraw')).toBeNull();
    expect(needsIdempotencyKey({ type: 'TIME_PERMIT' }, 'approve')).toBe(false);
    expect(linkRoute({ kind: 'shiftRequests' })).toBe('#/hr/requests');
  });

  it('opens the screen that shows the request in full, and keys the approvals that move money', () => {
    expect(linkRoute({ kind: 'member', memberId: 'm 1' })).toBe('#/members/m%201');
    expect(linkRoute({ kind: 'employee', employeeProfileId: 'e-1' })).toBe('#/hr/employees/e-1');
    expect(linkRoute({ kind: 'payroll' })).toBe('#/hr/payroll');
    expect(linkRoute({ kind: 'leads' })).toBe('#/leads');
    expect(needsIdempotencyKey({ type: 'SUBSCRIPTION_CANCEL' }, 'approve')).toBe(true);
    expect(needsIdempotencyKey({ type: 'SUBSCRIPTION_CANCEL' }, 'reject')).toBe(false);
    expect(needsIdempotencyKey({ type: 'LEAVE' }, 'approve')).toBe(false);
  });
});
