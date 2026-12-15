import type { StaffRole } from '@prisma/client';
import { ASSIGN_PERMISSION, type Permission } from '../common/permissions';
import { hasPermission, holdsAtOrganizationLevel, permissionsInBranch, type AssignmentLike, type StaffContext } from '../auth/staff-scope';

// SEC-RBAC-01 §6. Pure rules, checked against effective permissions recomputed under the RBAC lock (§6.6).

export function isOwner(staff: StaffContext): boolean {
  return staff.roles.includes('OWNER');
}

// A holder of role.manage at organization level is in effect in control of the system (threat 1); the subset
// rules do not apply to them. Accepted and audited.
function controlsRoles(actor: StaffContext): boolean {
  return holdsAtOrganizationLevel(actor, 'role.manage');
}

function isSubset(inner: Set<Permission>, outer: Set<Permission>): boolean {
  for (const p of inner) if (!outer.has(p)) return false;
  return true;
}

// The permission needed to give or manage a base role: staff.assign.manager / staff.assign.accountant are
// organization-level (defaults: OWNER, as today's owner-only roles); the others need staff.manage in the branch.
export function holdsAssignPermission(actor: StaffContext, role: StaffRole, branchId: string | null): boolean {
  if (role === 'OWNER') return isOwner(actor);
  const permission = ASSIGN_PERMISSION[role];
  if (permission === 'staff.manage') return branchId === null ? holdsAtOrganizationLevel(actor, permission) : hasPermission(actor, permission, branchId);
  return holdsAtOrganizationLevel(actor, permission);
}

// §6.2: may `actor` update, reset the password of, enable or disable, or set the assignments of `target`?
// Returns the reason it may not, or null. The caller reports a refusal as not found, as before.
export function manageRefusal(actor: StaffContext, target: StaffContext, targetAssignments: readonly AssignmentLike[]): string | null {
  if (isOwner(actor)) return null;
  // P1: only an owner acts on an owner.
  if (targetAssignments.some((a) => a.role === 'OWNER' && !a.customRoleId)) return 'only an owner may manage an owner';
  // An all-branch assignment carries organization power a per-branch comparison would not see: owner only.
  if (targetAssignments.some((a) => a.branchId === null)) return 'only an owner may manage staff assigned to all branches';
  for (const a of targetAssignments) {
    const branchId = a.branchId as string;
    if (!hasPermission(actor, 'staff.manage', branchId)) return 'target is outside your staff.manage branches';
    // Today's rule kept: only someone who could give the target's roles may manage them.
    if (!holdsAssignPermission(actor, a.role, branchId)) return `you cannot manage a ${a.role}`;
  }
  if (controlsRoles(actor)) return null;
  for (const branchId of new Set(targetAssignments.map((a) => a.branchId as string))) {
    if (!isSubset(permissionsInBranch(target, branchId), permissionsInBranch(actor, branchId))) {
      return 'the target holds permissions you do not hold';
    }
  }
  return null;
}

export interface RequestedAssignment {
  role: StaffRole;
  branchId: string | null;
  customRoleId: string | null;
}

// §6.3: may `actor` give this assignment? `grants` are the assignment's own effective permissions at its branch.
export function grantRefusal(actor: StaffContext, requested: RequestedAssignment, grants: Set<Permission>): string | null {
  if (requested.role === 'OWNER' && !requested.customRoleId) return isOwner(actor) ? null : 'only an owner may assign the owner role';
  if (requested.branchId === null) return isOwner(actor) ? null : 'only an owner may assign a role for all branches';
  if (!hasPermission(actor, 'staff.manage', requested.branchId)) return 'branch is outside your scope';
  if (!holdsAssignPermission(actor, requested.role, requested.branchId)) return `you cannot assign ${requested.role}`;
  if (isOwner(actor) || controlsRoles(actor)) return null;
  if (!isSubset(grants, permissionsInBranch(actor, requested.branchId))) return 'the role holds permissions you do not hold in that branch';
  return null;
}

// K1: a kiosk user is a kiosk only.
export function kioskRefusal(requested: readonly RequestedAssignment[]): string | null {
  if (requested.some((a) => a.role === 'KIOSK') && requested.length > 1) return 'a kiosk user can hold no other assignment';
  return null;
}
