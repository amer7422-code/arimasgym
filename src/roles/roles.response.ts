import type { RolePermissionOperation, StaffRole } from '@prisma/client';
import type { PermissionLevel } from '../common/permissions';

export interface RoleSummary {
  // A system role name, or the custom role's id. Used as {role} in the routes.
  key: string;
  kind: 'SYSTEM' | 'CUSTOM';
  name: string;
  description: string | null;
  baseRole: StaffRole;
  // OWNER and KIOSK are shown read-only (S1, K1).
  editable: boolean;
  grantedCount: number;
  holdersCount: number;
}

export interface CatalogEntry {
  code: string;
  level: PermissionLevel;
  kioskAllowed: boolean;
  // Shown on the roles screen: the group the permission belongs to, and what it allows, in Arabic.
  group: string;
  label: string;
  description: string;
}

export interface PermissionGroupEntry {
  key: string;
  name: string;
  description: string;
}

export interface RoleMatrixEntry {
  permission: string;
  granted: boolean;
  // Where the value comes from at the level asked for.
  source: 'OWNER' | 'BRANCH' | 'ORGANIZATION' | 'DEFAULT' | 'NOT_GRANTED' | 'NOT_ALLOWED';
}

export interface RolePermissionsResponse {
  branchId: string | null;
  groups: PermissionGroupEntry[];
  catalog: CatalogEntry[];
  roles: (RoleSummary & { permissions: RoleMatrixEntry[] })[];
}

export interface RolePermissionChangeResponse {
  id: string;
  role: StaffRole | null;
  customRoleId: string | null;
  branchId: string | null;
  permission: string;
  before: boolean | null;
  after: boolean | null;
  operation: RolePermissionOperation;
  reason: string | null;
  changedById: string;
  changedAt: Date;
}

export interface DeleteCustomRoleResponse {
  deleted: true;
}
