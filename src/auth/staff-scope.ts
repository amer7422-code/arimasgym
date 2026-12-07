import { ForbiddenException } from '@nestjs/common';
import type { StaffRole } from '@prisma/client';
import { permissionsFor, type Permission } from '../common/permissions';

export type BranchScope = { kind: 'all' } | { kind: 'some'; branchIds: string[] };

// What one assignment grants: a role's permissions in one branch, or in every branch.
export interface BranchGrant {
  branchId: string | null; // null = every branch (OWNER, or an assignment without a branch)
  permissions: Set<Permission>;
}

export interface StaffContext {
  userId: string;
  roles: StaffRole[];
  // Union of permissions over all assignments: used to decide whether a route is reachable at all.
  permissions: Set<Permission>;
  // Branches this request may touch. For a route that requires permissions, the guard narrows it to the
  // branches where the caller holds every required permission (see narrowScopeToPermissions).
  branchScope: BranchScope;
  grants: BranchGrant[];
}

export interface AssignmentLike {
  role: StaffRole;
  branchId: string | null;
}

// An OWNER, or any assignment with no branch, sees every branch.
// Otherwise the scope is the union of the assigned branches.
export function resolveStaffContext(userId: string, assignments: AssignmentLike[]): StaffContext {
  const roles = [...new Set(assignments.map((a) => a.role))];
  const grants: BranchGrant[] = assignments.map((a) => ({
    branchId: a.role === 'OWNER' ? null : a.branchId,
    permissions: permissionsFor([a.role]),
  }));
  return { userId, roles, permissions: permissionsFor(roles), branchScope: scopeOf(grants), grants };
}

function scopeOf(grants: BranchGrant[]): BranchScope {
  if (grants.some((g) => g.branchId === null)) return { kind: 'all' };
  return { kind: 'some', branchIds: [...new Set(grants.map((g) => g.branchId as string))] };
}

// Permissions are held per branch: a role assigned in branch A gives nothing in branch B.
// A permission is held in a branch when one assignment for that branch (or for every branch) grants it.
export function permissionsInBranch(staff: StaffContext, branchId: string): Set<Permission> {
  const out = new Set<Permission>();
  for (const g of staff.grants) {
    if (g.branchId === null || g.branchId === branchId) for (const p of g.permissions) out.add(p);
  }
  return out;
}

// The branches where the caller holds every one of `required`.
export function scopeForPermissions(staff: StaffContext, required: Permission[]): BranchScope {
  if (required.length === 0) return staff.branchScope;
  const everywhere = new Set<Permission>();
  for (const g of staff.grants) if (g.branchId === null) for (const p of g.permissions) everywhere.add(p);
  if (required.every((p) => everywhere.has(p))) return { kind: 'all' };
  const branchIds = [...new Set(staff.grants.map((g) => g.branchId).filter((id): id is string => id !== null))].filter((id) => {
    const held = permissionsInBranch(staff, id);
    return required.every((p) => held.has(p));
  });
  return { kind: 'some', branchIds };
}

// Returns a context whose branch scope covers only the branches where `required` is held.
export function narrowScopeToPermissions(staff: StaffContext, required: Permission[]): StaffContext {
  return { ...staff, branchScope: scopeForPermissions(staff, required) };
}

export function canAccessBranch(staff: StaffContext, branchId: string): boolean {
  return staff.branchScope.kind === 'all' || staff.branchScope.branchIds.includes(branchId);
}

// For writes that name a branch: outside scope is 403.
export function assertBranch(staff: StaffContext, branchId: string): void {
  if (!canAccessBranch(staff, branchId)) throw new ForbiddenException('Branch is outside your scope');
}

// Prisma `where` fragment for a branch-owned table.
export function branchFilter(staff: StaffContext, field = 'branchId'): Record<string, unknown> {
  return staff.branchScope.kind === 'all' ? {} : { [field]: { in: staff.branchScope.branchIds } };
}

// Branch ids to report on: the requested one (if in scope) or every branch in scope.
export function scopedBranchIds(staff: StaffContext, requested?: string): string[] | 'all' {
  if (requested) {
    assertBranch(staff, requested);
    return [requested];
  }
  return staff.branchScope.kind === 'all' ? 'all' : staff.branchScope.branchIds;
}

// Without a branch: held in at least one assignment. With a branch: held in that branch.
export function hasPermission(staff: StaffContext, permission: Permission, branchId?: string): boolean {
  if (branchId === undefined) return staff.permissions.has(permission);
  return permissionsInBranch(staff, branchId).has(permission);
}
