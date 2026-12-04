import { branchFilter, canAccessBranch, hasPermission, resolveStaffContext, scopedBranchIds } from './staff-scope';

describe('resolveStaffContext', () => {
  it('gives an OWNER every branch even when the assignment names one', () => {
    const ctx = resolveStaffContext('u1', [{ role: 'OWNER', branchId: 'b1' }]);
    expect(ctx.branchScope).toEqual({ kind: 'all' });
    expect(canAccessBranch(ctx, 'b9')).toBe(true);
    expect(branchFilter(ctx)).toEqual({});
    expect(scopedBranchIds(ctx)).toBe('all');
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
    expect(() => scopedBranchIds(ctx, 'b3')).toThrow();
    expect(scopedBranchIds(ctx, 'b2')).toEqual(['b2']);
  });

  it('derives permissions from roles', () => {
    const trainer = resolveStaffContext('t', [{ role: 'TRAINER', branchId: 'b1' }]);
    expect(hasPermission(trainer, 'member.read')).toBe(true);
    expect(hasPermission(trainer, 'member.write')).toBe(false);
    const owner = resolveStaffContext('o', [{ role: 'OWNER', branchId: null }]);
    expect(hasPermission(owner, 'branch.manage')).toBe(true);
  });
});
