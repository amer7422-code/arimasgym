import type { StaffRole } from '@prisma/client';

export type BranchScope = { kind: 'all' } | { kind: 'some'; branchIds: string[] };

export interface StaffContext {
  userId: string;
  roles: StaffRole[];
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
  return { userId, roles, branchScope };
}

export function canAccessBranch(staff: StaffContext, branchId: string): boolean {
  return staff.branchScope.kind === 'all' || staff.branchScope.branchIds.includes(branchId);
}

// Prisma `where` fragment for a branch-owned table.
export function branchFilter(staff: StaffContext, field = 'branchId'): Record<string, unknown> {
  return staff.branchScope.kind === 'all' ? {} : { [field]: { in: staff.branchScope.branchIds } };
}

export function hasAnyRole(staff: StaffContext, required: StaffRole[]): boolean {
  return staff.roles.includes('OWNER') || required.some((role) => staff.roles.includes(role));
}
