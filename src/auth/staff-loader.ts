import type { Prisma, PrismaClient, StaffRole } from '@prisma/client';
import { needsAllBranchIds, resolveStaffContext, type AssignmentLike, type PermissionSetting, type StaffContext } from './staff-scope';

type Db = PrismaClient | Prisma.TransactionClient;

// Assignment fields needed to resolve permissions (SEC-RBAC-01 §5.2).
export const ASSIGNMENT_RESOLUTION_SELECT = {
  role: true,
  branchId: true,
  customRoleId: true,
  customRole: { select: { deletedAt: true } },
} as const;

export type AssignmentRow = {
  role: StaffRole;
  branchId: string | null;
  customRoleId: string | null;
  customRole: { deletedAt: Date | null } | null;
};

export function toAssignmentLike(row: AssignmentRow): AssignmentLike {
  return { role: row.role, branchId: row.branchId, customRoleId: row.customRoleId, customRoleDeleted: row.customRoleId !== null && Boolean(row.customRole?.deletedAt) };
}

// The settings rows of the roles these assignments use. Read on every request (§5.4: no cache), so a change,
// a revocation included, applies on the next request on every instance.
export async function settingsFor(db: Db, assignments: readonly AssignmentLike[]): Promise<PermissionSetting[]> {
  const systemRoles = [...new Set(assignments.filter((a) => !a.customRoleId && a.role !== 'OWNER').map((a) => a.role))];
  const customRoleIds = [...new Set(assignments.map((a) => a.customRoleId).filter((id): id is string => Boolean(id)))];
  if (systemRoles.length === 0 && customRoleIds.length === 0) return [];
  return db.rolePermissionSetting.findMany({
    where: {
      OR: [
        ...(systemRoles.length > 0 ? [{ role: { in: systemRoles }, customRoleId: null }] : []),
        ...(customRoleIds.length > 0 ? [{ customRoleId: { in: customRoleIds } }] : []),
      ],
    },
    select: { role: true, customRoleId: true, branchId: true, permission: true, granted: true },
  });
}

export async function resolveWithSettings(db: Db, userId: string, rows: readonly AssignmentRow[]): Promise<StaffContext> {
  const assignments = rows.map(toAssignmentLike);
  const settings = await settingsFor(db, assignments);
  const allBranchIds = needsAllBranchIds(assignments, settings)
    ? (await db.branch.findMany({ select: { id: true } })).map((b) => b.id)
    : undefined;
  return resolveStaffContext(userId, assignments, { settings, allBranchIds });
}

// The current effective permissions of a user, read from the database (used under the RBAC lock, §6.6).
export async function loadStaffContext(db: Db, userId: string): Promise<StaffContext> {
  const rows = await db.staffAssignment.findMany({ where: { userId }, select: ASSIGNMENT_RESOLUTION_SELECT });
  return resolveWithSettings(db, userId, rows);
}
