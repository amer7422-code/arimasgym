import { ForbiddenException } from '@nestjs/common';
import type { StaffRole } from '@prisma/client';
import { permissionsFor, type Permission } from '../common/permissions';

export type BranchScope = { kind: 'all' } | { kind: 'some'; branchIds: string[] };

export interface StaffContext {
  userId: string;
  roles: StaffRole[];
  permissions: Set<Permission>;
  branchScope: BranchScope;
}

export interface AssignmentLike {
  role: StaffRole;
  branchId: string | null;
}

// An OWNER, or any assignment with no branch, sees every branch.
// Otherwise the scope is the union of the assigned branches.
export function resolveStaffContext(userId: string, assignments: AssignmentLike[]): StaffContext {
  const roles = [...new Set(assignments.map((a) => a.role))];
  const allBranches = assignments.some((a) => a.role === 'OWNER' || a.branchId === null);
  const branchScope: BranchScope = allBranches
    ? { kind: 'all' }
    : { kind: 'some', branchIds: [...new Set(assignments.map((a) => a.branchId as string))] };
  return { userId, roles, permissions: permissionsFor(roles), branchScope };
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

export function hasPermission(staff: StaffContext, permission: Permission): boolean {
  return staff.permissions.has(permission);
}
