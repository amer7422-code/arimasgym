import {
  assertBranch,
  branchFilter,
  canAccessBranch,
  hasPermission,
  holdsAtOrganizationLevel,
  narrowScopeToPermissions,
  permissionsInBranch,
  resolveStaffContext,
  scopedBranchIds,
  scopeForPermissions,
} from './staff-scope';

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

  it('holds permissions per branch: a role in one branch grants nothing in another', () => {
    const ctx = resolveStaffContext('u1', [
      { role: 'BRANCH_MANAGER', branchId: 'b1' },
      { role: 'RECEPTIONIST', branchId: 'b2' },
    ]);
    expect(hasPermission(ctx, 'payment.refund')).toBe(true); // held somewhere: the route is reachable
    expect(hasPermission(ctx, 'payment.refund', 'b1')).toBe(true);
    expect(hasPermission(ctx, 'payment.refund', 'b2')).toBe(false);
    expect(hasPermission(ctx, 'checkin.record', 'b2')).toBe(true);
    expect(permissionsInBranch(ctx, 'b3').size).toBe(0);

    expect(scopeForPermissions(ctx, ['payment.refund'])).toEqual({ kind: 'some', branchIds: ['b1'] });
    expect(scopeForPermissions(ctx, ['checkin.record'])).toEqual({ kind: 'some', branchIds: ['b1', 'b2'] });
    expect(scopeForPermissions(ctx, [])).toEqual({ kind: 'some', branchIds: ['b1', 'b2'] });

    const refund = narrowScopeToPermissions(ctx, ['payment.refund']);
    expect(canAccessBranch(refund, 'b2')).toBe(false);
    expect(branchFilter(refund)).toEqual({ branchId: { in: ['b1'] } });
    expect(() => assertBranch(refund, 'b2')).toThrow('Branch is outside your scope');
  });

  it('requires every route permission in the same branch', () => {
    const ctx = resolveStaffContext('u1', [
      { role: 'TRAINER', branchId: 'b1' }, // member.read only
      { role: 'RECEPTIONIST', branchId: 'b2' },
    ]);
    expect(scopeForPermissions(ctx, ['member.read', 'member.write'])).toEqual({ kind: 'some', branchIds: ['b2'] });
    const split = resolveStaffContext('u2', [
      { role: 'TRAINER', branchId: 'b1' },
      { role: 'KIOSK', branchId: 'b2' },
    ]);
    expect(scopeForPermissions(split, ['member.read', 'checkin.record'])).toEqual({ kind: 'some', branchIds: [] });
  });

  it('lets every-branch grants apply everywhere and combine with branch grants', () => {
    const owner = resolveStaffContext('o', [{ role: 'OWNER', branchId: 'b1' }]);
    expect(scopeForPermissions(owner, ['payment.refund', 'branch.manage'])).toEqual({ kind: 'all' });
    const mixed = resolveStaffContext('m', [
      { role: 'TRAINER', branchId: null }, // member.read everywhere
      { role: 'RECEPTIONIST', branchId: 'b2' },
    ]);
    expect(scopeForPermissions(mixed, ['member.read'])).toEqual({ kind: 'all' });
    expect(scopeForPermissions(mixed, ['member.write'])).toEqual({ kind: 'some', branchIds: ['b2'] });
    expect(hasPermission(mixed, 'member.read', 'b7')).toBe(true);
  });

  it('requires an organization-level grant for cross-branch attendance history', () => {
    const branchOnly = resolveStaffContext('b', [{ role: 'BRANCH_MANAGER', branchId: 'b1' }], {
      settings: [{ role: 'BRANCH_MANAGER', customRoleId: null, branchId: 'b1', permission: 'checkin.history.all_branches', granted: true }],
    });
    expect(hasPermission(branchOnly, 'checkin.history.all_branches')).toBe(false);
    expect(holdsAtOrganizationLevel(branchOnly, 'checkin.history.all_branches')).toBe(false);

    const organizationGrant = resolveStaffContext('o', [{ role: 'BRANCH_MANAGER', branchId: null }], {
      settings: [{ role: 'BRANCH_MANAGER', customRoleId: null, branchId: null, permission: 'checkin.history.all_branches', granted: true }],
    });
    expect(hasPermission(organizationGrant, 'checkin.history.all_branches')).toBe(true);
    expect(holdsAtOrganizationLevel(organizationGrant, 'checkin.history.all_branches')).toBe(true);
    expect(holdsAtOrganizationLevel(organizationGrant, 'checkin.history.read')).toBe(true);
  });

  it('derives permissions from roles', () => {
    const trainer = resolveStaffContext('t', [{ role: 'TRAINER', branchId: 'b1' }]);
    expect(hasPermission(trainer, 'member.read')).toBe(true);
    expect(hasPermission(trainer, 'member.write')).toBe(false);
    const owner = resolveStaffContext('o', [{ role: 'OWNER', branchId: null }]);
    expect(hasPermission(owner, 'branch.manage')).toBe(true);
  });
});
