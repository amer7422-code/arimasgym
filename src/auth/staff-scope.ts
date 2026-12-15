import { ForbiddenException } from '@nestjs/common';
import type { StaffRole } from '@prisma/client';
import { KIOSK_ALLOWED, PERMISSION_LEVELS, PERMISSIONS, ROLE_PERMISSIONS, type Permission } from '../common/permissions';

export type BranchScope = { kind: 'all' } | { kind: 'some'; branchIds: string[] };

// What one assignment grants: a role's permissions in one branch, or in every branch.
export interface BranchGrant {
  branchId: string | null; // null = every branch, present and future (OWNER, or an organization-level grant)
  permissions: Set<Permission>;
}

export interface StaffContext {
  userId: string;
  // Base system roles of the caller's live assignments. A custom role's assignment carries its base role,
  // which grants nothing by itself; only an OWNER assignment ever makes this include OWNER.
  roles: StaffRole[];
  // Custom roles behind the caller's assignments (SEC-RBAC-01 §6.7), recorded with audit and outbox rows.
  customRoleIds?: string[];
  // Union of permissions over all grants: used to decide whether a route is reachable at all.
  permissions: Set<Permission>;
  // Branches this request may touch. For a route that requires permissions, the guard narrows it to the
  // branches where the caller holds every required permission (see narrowScopeToPermissions).
  branchScope: BranchScope;
  grants: BranchGrant[];
}

export interface AssignmentLike {
  role: StaffRole;
  branchId: string | null;
  // Set when the assignment is to a custom role; `role` then holds its base role (SEC-RBAC-01 §4.3).
  customRoleId?: string | null;
  // A soft-deleted custom role grants nothing (§6.3 rule 6).
  customRoleDeleted?: boolean;
}

// One row of role_permission_settings. branchId null is the organization setting of the role.
export interface PermissionSetting {
  role: StaffRole | null;
  customRoleId: string | null;
  branchId: string | null;
  permission: string;
  granted: boolean;
}

export interface ResolutionInput {
  settings?: readonly PermissionSetting[];
  // Every branch id, active or not. Needed only when an all-branch assignment's role has branch overrides,
  // so that the explicit list of branches can be built (§5.3).
  allBranchIds?: readonly string[];
}

// The settings of one role (system or custom), indexed for resolution.
export class RoleSettings {
  private readonly org = new Map<string, boolean>();
  private readonly branch = new Map<string, Map<string, boolean>>();

  constructor(rows: readonly PermissionSetting[]) {
    for (const row of rows) {
      if (row.branchId === null) this.org.set(row.permission, row.granted);
      else {
        const perBranch = this.branch.get(row.branchId) ?? new Map<string, boolean>();
        perBranch.set(row.permission, row.granted);
        this.branch.set(row.branchId, perBranch);
      }
    }
  }

  orgValue(permission: Permission): boolean | undefined {
    return this.org.get(permission);
  }

  branchValue(branchId: string, permission: Permission): boolean | undefined {
    return this.branch.get(branchId)?.get(permission);
  }

  hasBranchRows(): boolean {
    return this.branch.size > 0;
  }

  branchIds(): string[] {
    return [...this.branch.keys()];
  }

  removedInSomeBranch(permission: Permission): boolean {
    for (const perBranch of this.branch.values()) if (perBranch.get(permission) === false) return true;
    return false;
  }
}

// Roles recorded with audit and outbox rows: the base roles, then `custom:<id>` for each custom role (§6.7).
export function actorRolesOf(staff: Pick<StaffContext, 'roles' | 'customRoleIds'>): string[] {
  return [...staff.roles, ...(staff.customRoleIds ?? []).map((id) => `custom:${id}`)];
}

export function roleKey(role: StaffRole, customRoleId?: string | null): string {
  return customRoleId ? `custom:${customRoleId}` : role;
}

export function settingsByRole(settings: readonly PermissionSetting[]): Map<string, RoleSettings> {
  const grouped = new Map<string, PermissionSetting[]>();
  for (const row of settings) {
    const key = row.customRoleId ? `custom:${row.customRoleId}` : (row.role as StaffRole);
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }
  return new Map([...grouped].map(([key, rows]) => [key, new RoleSettings(rows)]));
}

// SEC-RBAC-01 §5.2. `branchId` null asks for the organization level (an all-branch assignment).
export function effectivePermission(
  assignment: AssignmentLike,
  settings: RoleSettings | undefined,
  branchId: string | null,
  permission: Permission,
): boolean {
  if (assignment.role === 'OWNER' && !assignment.customRoleId) return true; // S1
  if (assignment.customRoleId && assignment.customRoleDeleted) return false;
  const level = PERMISSION_LEVELS[permission];
  if (level === 'ORG' && assignment.branchId !== null) return false;
  if (assignment.role === 'KIOSK' && !KIOSK_ALLOWED.includes(permission)) return false; // K1
  if (branchId !== null && level === 'BRANCH') {
    const value = settings?.branchValue(branchId, permission);
    if (value !== undefined) return value;
  }
  const orgValue = settings?.orgValue(permission);
  if (orgValue !== undefined) return orgValue;
  if (assignment.customRoleId) return false;
  return ROLE_PERMISSIONS[assignment.role].includes(permission);
}

function permissionsWhere(predicate: (p: Permission) => boolean): Set<Permission> {
  return new Set(PERMISSIONS.filter(predicate));
}

// The grants of one assignment. An all-branch assignment gives one organization-level grant; when its role
// removes or adds a BRANCH permission in some branch, the permissions concerned move to explicit per-branch
// grants over every branch, so that `all` never covers a branch where the permission is removed (§5.3).
export function grantsFor(assignment: AssignmentLike, settings: RoleSettings | undefined, allBranchIds?: readonly string[]): BranchGrant[] {
  if (assignment.customRoleId && assignment.customRoleDeleted) return [];
  if (assignment.role === 'OWNER' && !assignment.customRoleId) return [{ branchId: null, permissions: new Set(PERMISSIONS) }];
  if (assignment.branchId !== null) {
    const branchId = assignment.branchId;
    return [{ branchId, permissions: permissionsWhere((p) => effectivePermission(assignment, settings, branchId, p)) }];
  }
  const organization = permissionsWhere((p) => effectivePermission(assignment, settings, null, p) && !(PERMISSION_LEVELS[p] === 'BRANCH' && settings?.removedInSomeBranch(p)));
  const grants: BranchGrant[] = [{ branchId: null, permissions: organization }];
  if (settings?.hasBranchRows()) {
    const branchIds = allBranchIds ?? settings.branchIds();
    for (const id of branchIds) {
      const here = permissionsWhere((p) => PERMISSION_LEVELS[p] !== 'ORG' && !organization.has(p) && effectivePermission(assignment, settings, id, p));
      if (here.size > 0) grants.push({ branchId: id, permissions: here });
    }
  }
  return grants;
}

// Whether resolving these assignments needs every branch id (an all-branch assignment whose role has
// branch overrides). The guard loads the branch list only then.
export function needsAllBranchIds(assignments: readonly AssignmentLike[], settings: readonly PermissionSetting[]): boolean {
  const byRole = settingsByRole(settings);
  return assignments.some((a) => a.branchId === null && a.role !== 'OWNER' && byRole.get(roleKey(a.role, a.customRoleId))?.hasBranchRows());
}

// An OWNER, or any assignment with no branch, sees every branch.
// Otherwise the scope is the union of the assigned branches.
export function resolveStaffContext(userId: string, assignments: readonly AssignmentLike[], input: ResolutionInput = {}): StaffContext {
  const live = assignments.filter((a) => !(a.customRoleId && a.customRoleDeleted));
  const byRole = settingsByRole(input.settings ?? []);
  const grants = live.flatMap((a) => grantsFor(a, byRole.get(roleKey(a.role, a.customRoleId)), input.allBranchIds));
  const permissions = new Set<Permission>();
  for (const g of grants) for (const p of g.permissions) permissions.add(p);
  return {
    userId,
    roles: [...new Set(live.map((a) => a.role))],
    customRoleIds: [...new Set(live.map((a) => a.customRoleId).filter((id): id is string => Boolean(id)))],
    permissions,
    branchScope: scopeOf(live),
    grants,
  };
}

function scopeOf(assignments: readonly AssignmentLike[]): BranchScope {
  if (assignments.some((a) => a.branchId === null || (a.role === 'OWNER' && !a.customRoleId))) return { kind: 'all' };
  return { kind: 'some', branchIds: [...new Set(assignments.map((a) => a.branchId as string))] };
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

// Held at organization level: through an organization-level grant (an all-branch assignment, or OWNER).
// ORG permissions, and the organization-wide half of a MIXED permission, are only ever held this way.
export function holdsAtOrganizationLevel(staff: StaffContext, permission: Permission): boolean {
  return staff.grants.some((g) => g.branchId === null && g.permissions.has(permission));
}

export function assertOrganizationLevel(staff: StaffContext, permission: Permission): void {
  if (!holdsAtOrganizationLevel(staff, permission)) throw new ForbiddenException(`Organization-wide changes need ${permission} for all branches`);
}

// The branches where the caller holds every one of `required`. `all` only for an organization-level
// grant with no branch removing it (§5.3); otherwise an explicit list.
export function scopeForPermissions(staff: StaffContext, required: Permission[]): BranchScope {
  if (required.length === 0) return staff.branchScope;
  if (required.every((p) => holdsAtOrganizationLevel(staff, p))) return { kind: 'all' };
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

// Without a branch: held in at least one grant. With a branch: held in that branch.
// Service code that calls this without a branch is listed in SEC-RBAC-01 PR 1 and checked by a test.
export function hasPermission(staff: StaffContext, permission: Permission, branchId?: string): boolean {
  if (branchId === undefined) return staff.permissions.has(permission);
  return permissionsInBranch(staff, branchId).has(permission);
}
