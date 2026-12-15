import { PERMISSION_LEVELS, PERMISSIONS, ROLE_PERMISSIONS, KIOSK_ALLOWED, type Permission } from '../common/permissions';
import { PERMISSION_GROUPS, PERMISSION_INFO } from '../common/permission-info';
import { catalogEntries } from '../roles/roles.service';
import { catalogDifferences } from './permission-catalog.check';
import {
  actorRolesOf,
  branchFilter,
  hasPermission,
  holdsAtOrganizationLevel,
  needsAllBranchIds,
  permissionsInBranch,
  resolveStaffContext,
  scopeForPermissions,
  type PermissionSetting,
} from './staff-scope';

// SEC-RBAC-01 §5.2 and §5.3: how role settings change what a staff member holds.

function setting(partial: Partial<PermissionSetting> & { permission: Permission; granted: boolean }): PermissionSetting {
  return { role: null, customRoleId: null, branchId: null, ...partial };
}

const BRANCH_ROLES = ['BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'] as const;

describe('SEC-RBAC-01 permission resolution', () => {
  it('reproduces the code defaults exactly when there are no settings', () => {
    for (const role of BRANCH_ROLES) {
      const ctx = resolveStaffContext('u', [{ role, branchId: 'b1' }]);
      const expected = ROLE_PERMISSIONS[role].filter((p) => PERMISSION_LEVELS[p] !== 'ORG');
      expect([...permissionsInBranch(ctx, 'b1')].sort()).toEqual([...expected].sort());
      expect(permissionsInBranch(ctx, 'b2').size).toBe(0);
    }
    const owner = resolveStaffContext('o', [{ role: 'OWNER', branchId: null }]);
    expect([...owner.permissions].sort()).toEqual([...PERMISSIONS].sort());
  });

  it('applies a branch setting over the organization setting, and the organization setting over the default', () => {
    const settings = [
      setting({ role: 'RECEPTIONIST', permission: 'payment.refund', granted: true }),
      setting({ role: 'RECEPTIONIST', branchId: 'b2', permission: 'payment.refund', granted: false }),
      setting({ role: 'RECEPTIONIST', permission: 'pos.sell', granted: false }),
    ];
    const ctx = resolveStaffContext('u', [{ role: 'RECEPTIONIST', branchId: 'b1' }, { role: 'RECEPTIONIST', branchId: 'b2' }], { settings });
    expect(hasPermission(ctx, 'payment.refund', 'b1')).toBe(true);
    expect(hasPermission(ctx, 'payment.refund', 'b2')).toBe(false);
    expect(hasPermission(ctx, 'pos.sell', 'b1')).toBe(false);
    expect(hasPermission(ctx, 'member.read', 'b1')).toBe(true);
    expect(scopeForPermissions(ctx, ['payment.refund'])).toEqual({ kind: 'some', branchIds: ['b1'] });
  });

  it('never gives an ORG permission through a branch assignment', () => {
    const settings = [setting({ role: 'BRANCH_MANAGER', permission: 'branch.manage', granted: true })];
    const ctx = resolveStaffContext('u', [{ role: 'BRANCH_MANAGER', branchId: 'b1' }], { settings });
    expect(ctx.permissions.has('branch.manage')).toBe(false);
    const global = resolveStaffContext('g', [{ role: 'BRANCH_MANAGER', branchId: null }], { settings });
    expect(holdsAtOrganizationLevel(global, 'branch.manage')).toBe(true);
  });

  it('keeps a kiosk to its allow-list whatever the settings say', () => {
    const settings = [setting({ role: 'KIOSK', permission: 'member.read', granted: true })];
    const ctx = resolveStaffContext('k', [{ role: 'KIOSK', branchId: 'b1' }], { settings });
    expect([...ctx.permissions]).toEqual([...KIOSK_ALLOWED]);
  });

  it('gives a custom role only what its rows grant, and nothing once deleted', () => {
    const settings = [setting({ customRoleId: 'c1', permission: 'member.read', granted: true })];
    const live = resolveStaffContext('u', [{ role: 'TRAINER', branchId: 'b1', customRoleId: 'c1' }], { settings });
    expect([...live.permissions]).toEqual(['member.read']);
    expect(live.customRoleIds).toEqual(['c1']);
    expect(actorRolesOf(live)).toEqual(['TRAINER', 'custom:c1']);

    const deleted = resolveStaffContext('u', [{ role: 'TRAINER', branchId: 'b1', customRoleId: 'c1', customRoleDeleted: true }], { settings });
    expect(deleted.permissions.size).toBe(0);
    expect(deleted.branchScope).toEqual({ kind: 'some', branchIds: [] });
  });

  it('ignores settings for the owner role', () => {
    const settings = [setting({ role: 'OWNER' as never, permission: 'pos.sell', granted: false })];
    const owner = resolveStaffContext('o', [{ role: 'OWNER', branchId: null }], { settings });
    expect(holdsAtOrganizationLevel(owner, 'pos.sell')).toBe(true);
  });

  it('gives an all-branch assignment `all` only while no branch removes the permission', () => {
    const plain = resolveStaffContext('u', [{ role: 'ACCOUNTANT', branchId: null }]);
    // A branch created later is covered: the scope is `all`, not a list taken at login.
    expect(scopeForPermissions(plain, ['invoice.read'])).toEqual({ kind: 'all' });

    const settings = [setting({ role: 'ACCOUNTANT', branchId: 'b2', permission: 'invoice.read', granted: false })];
    const allBranchIds = ['b1', 'b2', 'b3'];
    expect(needsAllBranchIds([{ role: 'ACCOUNTANT', branchId: null }], settings)).toBe(true);
    const ctx = resolveStaffContext('u', [{ role: 'ACCOUNTANT', branchId: null }], { settings, allBranchIds });
    expect(holdsAtOrganizationLevel(ctx, 'invoice.read')).toBe(false);
    expect(scopeForPermissions(ctx, ['invoice.read'])).toEqual({ kind: 'some', branchIds: ['b1', 'b3'] });
    expect(hasPermission(ctx, 'invoice.read', 'b2')).toBe(false);
    // Other permissions keep `all`.
    expect(scopeForPermissions(ctx, ['report.view'])).toEqual({ kind: 'all' });
  });

  it('narrows branchFilter to the branches where the permission is held', () => {
    const settings = [setting({ role: 'ACCOUNTANT', branchId: 'b2', permission: 'invoice.read', granted: false })];
    const ctx = resolveStaffContext('u', [{ role: 'ACCOUNTANT', branchId: 'b1' }, { role: 'ACCOUNTANT', branchId: 'b2' }], { settings });
    const narrowed = { ...ctx, branchScope: scopeForPermissions(ctx, ['invoice.read']) };
    expect(branchFilter(narrowed)).toEqual({ branchId: { in: ['b1'] } });
  });

  it('adds a branch-only grant for an all-branch assignment', () => {
    const settings = [setting({ role: 'TRAINER', branchId: 'b2', permission: 'checkin.record', granted: true })];
    const ctx = resolveStaffContext('u', [{ role: 'TRAINER', branchId: null }], { settings, allBranchIds: ['b1', 'b2'] });
    expect(hasPermission(ctx, 'checkin.record', 'b2')).toBe(true);
    expect(hasPermission(ctx, 'checkin.record', 'b1')).toBe(false);
    expect(scopeForPermissions(ctx, ['checkin.record'])).toEqual({ kind: 'some', branchIds: ['b2'] });
  });
});

describe('permission explanations', () => {
  it('puts every permission, present or future, in a known group with an Arabic label and explanation', () => {
    const groups = new Set(PERMISSION_GROUPS.map((g) => g.key));
    for (const code of PERMISSIONS) {
      const info = PERMISSION_INFO[code];
      expect(groups.has(info.group)).toBe(true);
      expect(info.label.trim().length).toBeGreaterThan(2);
      expect(info.description.trim().length).toBeGreaterThan(5);
    }
    const entries = catalogEntries();
    expect(entries.map((e) => e.code).sort()).toEqual([...PERMISSIONS].sort());
    // Every group has at least one permission, so the screen shows no empty group.
    for (const g of PERMISSION_GROUPS) expect(entries.some((e) => e.group === g.key)).toBe(true);
  });
});

describe('permission_catalog check', () => {
  const rows = PERMISSIONS.map((code) => ({ code, level: PERMISSION_LEVELS[code], kioskAllowed: KIOSK_ALLOWED.includes(code) }));

  it('finds no difference when the table matches the code', () => {
    expect(catalogDifferences(rows)).toEqual([]);
  });

  it('reports a missing, changed or unknown row', () => {
    const changed = rows.filter((r) => r.code !== 'pos.sell').map((r) => (r.code === 'unit.manage' ? { ...r, level: 'BRANCH' } : r));
    const differences = catalogDifferences([...changed, { code: 'made.up', level: 'BRANCH', kioskAllowed: false }]);
    expect(differences).toEqual(expect.arrayContaining([
      'pos.sell: missing from permission_catalog',
      'unit.manage: level BRANCH in the database, ORG in code',
      'made.up: in permission_catalog but not in code',
    ]));
    expect(differences).toHaveLength(3);
  });
});
