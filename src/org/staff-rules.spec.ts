import { resolveStaffContext, type AssignmentLike, type PermissionSetting } from '../auth/staff-scope';
import { grantRefusal, kioskRefusal, manageRefusal } from './staff-rules';

// SEC-RBAC-01 §6.2–§6.5 as pure rules. The org service applies them under the RBAC lock.

const owner = resolveStaffContext('owner', [{ role: 'OWNER', branchId: null }]);
const managerB1 = resolveStaffContext('manager', [{ role: 'BRANCH_MANAGER', branchId: 'b1' }]);

function target(assignments: AssignmentLike[], settings: PermissionSetting[] = []) {
  return { ctx: resolveStaffContext('target', assignments, { settings }), assignments };
}

describe('manageRefusal (§6.2)', () => {
  it('lets an owner manage anyone, an owner included', () => {
    const t = target([{ role: 'OWNER', branchId: null }]);
    expect(manageRefusal(owner, t.ctx, t.assignments)).toBeNull();
  });

  it('keeps an owner out of reach of everyone else (P1)', () => {
    const t = target([{ role: 'OWNER', branchId: null }]);
    expect(manageRefusal(managerB1, t.ctx, t.assignments)).toMatch(/owner/);
  });

  it('keeps all-branch staff for owners', () => {
    const t = target([{ role: 'TRAINER', branchId: null }]);
    expect(manageRefusal(managerB1, t.ctx, t.assignments)).not.toBeNull();
  });

  it('lets a manager manage a receptionist in their branch only', () => {
    const inBranch = target([{ role: 'RECEPTIONIST', branchId: 'b1' }]);
    expect(manageRefusal(managerB1, inBranch.ctx, inBranch.assignments)).toBeNull();
    const elsewhere = target([{ role: 'RECEPTIONIST', branchId: 'b2' }]);
    expect(manageRefusal(managerB1, elsewhere.ctx, elsewhere.assignments)).not.toBeNull();
  });

  it('keeps today’s rule that a manager cannot manage another manager or an accountant', () => {
    for (const role of ['BRANCH_MANAGER', 'ACCOUNTANT'] as const) {
      const t = target([{ role, branchId: 'b1' }]);
      expect(manageRefusal(managerB1, t.ctx, t.assignments)).toMatch(new RegExp(role));
    }
  });

  it('refuses when the target holds a permission the actor lacks in that branch', () => {
    const settings: PermissionSetting[] = [
      { role: 'BRANCH_MANAGER', customRoleId: null, branchId: 'b1', permission: 'pos.sell', granted: false },
    ];
    const manager = resolveStaffContext('manager', [{ role: 'BRANCH_MANAGER', branchId: 'b1' }], { settings });
    const t = target([{ role: 'RECEPTIONIST', branchId: 'b1' }]);
    expect(manageRefusal(manager, t.ctx, t.assignments)).toMatch(/do not hold/);
  });
});

describe('grantRefusal (§6.3)', () => {
  it('lets only an owner give the owner role or an all-branch assignment', () => {
    expect(grantRefusal(owner, { role: 'OWNER', branchId: null, customRoleId: null }, new Set())).toBeNull();
    expect(grantRefusal(managerB1, { role: 'OWNER', branchId: null, customRoleId: null }, new Set())).not.toBeNull();
    expect(grantRefusal(managerB1, { role: 'TRAINER', branchId: null, customRoleId: null }, new Set(['member.read']))).not.toBeNull();
  });

  it('lets a manager give a receptionist role in their own branch', () => {
    expect(grantRefusal(managerB1, { role: 'RECEPTIONIST', branchId: 'b1', customRoleId: null }, new Set(['member.read']))).toBeNull();
    expect(grantRefusal(managerB1, { role: 'RECEPTIONIST', branchId: 'b2', customRoleId: null }, new Set(['member.read']))).not.toBeNull();
    expect(grantRefusal(managerB1, { role: 'BRANCH_MANAGER', branchId: 'b1', customRoleId: null }, new Set())).not.toBeNull();
  });

  it('refuses a role that holds more than the actor holds in that branch', () => {
    const refusal = grantRefusal(managerB1, { role: 'TRAINER', branchId: 'b1', customRoleId: 'c1' }, new Set(['plan.manage']));
    expect(refusal).toMatch(/do not hold/);
  });

  it('lets an organization-level role.manage holder skip the subset rule', () => {
    const settings: PermissionSetting[] = [
      { role: 'BRANCH_MANAGER', customRoleId: null, branchId: null, permission: 'role.manage', granted: true },
    ];
    const controller = resolveStaffContext('c', [{ role: 'BRANCH_MANAGER', branchId: null }], { settings });
    expect(grantRefusal(controller, { role: 'TRAINER', branchId: 'b1', customRoleId: 'c1' }, new Set(['plan.manage']))).toBeNull();
  });
});

describe('kioskRefusal (K1)', () => {
  it('lets a kiosk user hold only the kiosk assignment', () => {
    expect(kioskRefusal([{ role: 'KIOSK', branchId: 'b1', customRoleId: null }])).toBeNull();
    expect(kioskRefusal([
      { role: 'KIOSK', branchId: 'b1', customRoleId: null },
      { role: 'TRAINER', branchId: 'b1', customRoleId: null },
    ])).not.toBeNull();
  });
});
