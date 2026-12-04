import { branchFilter, canAccessBranch, hasAnyRole, resolveStaffContext } from './staff-scope';

describe('resolveStaffContext', () => {
  it('gives an OWNER every branch even when the assignment names one', () => {
    const ctx = resolveStaffContext('u1', [{ role: 'OWNER', branchId: 'b1' }]);
    expect(ctx.branchScope).toEqual({ kind: 'all' });
    expect(canAccessBranch(ctx, 'b9')).toBe(true);
    expect(branchFilter(ctx)).toEqual({});
  });

  it('gives a null-branch assignment every branch', () => {
    const ctx = resolveStaffContext('u1', [{ role: 'ACCOUNTANT', branchId: null }]);
    expect(ctx.branchScope).toEqual({ kind: 'all' });
  });

  it('limits a branch manager to the union of assigned branches', () => {
    const ctx = resolveStaffContext('u1', [
      { role: 'BRANCH_MANAGER', branchId: 'b1' },
      { role: 'RECEPTIONIST', branchId: 'b2' },
      { role: 'RECEPTIONIST', branchId: 'b1' },
    ]);
    expect(ctx.branchScope).toEqual({ kind: 'some', branchIds: ['b1', 'b2'] });
    expect(ctx.roles).toEqual(['BRANCH_MANAGER', 'RECEPTIONIST']);
    expect(canAccessBranch(ctx, 'b3')).toBe(false);
    expect(branchFilter(ctx, 'homeBranchId')).toEqual({ homeBranchId: { in: ['b1', 'b2'] } });
  });

  it('lets OWNER pass any role check and others only their own roles', () => {
    expect(hasAnyRole(resolveStaffContext('o', [{ role: 'OWNER', branchId: null }]), ['ACCOUNTANT'])).toBe(true);
    const trainer = resolveStaffContext('t', [{ role: 'TRAINER', branchId: 'b1' }]);
    expect(hasAnyRole(trainer, ['TRAINER'])).toBe(true);
    expect(hasAnyRole(trainer, ['BRANCH_MANAGER'])).toBe(false);
  });
});
