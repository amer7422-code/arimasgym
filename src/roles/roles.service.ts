import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, StaffRole, type RolePermissionOperation } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertOrganizationLevel, effectivePermission, RoleSettings, type AssignmentLike, type StaffContext } from '../auth/staff-scope';
import { loadStaffContext } from '../auth/staff-loader';
import { CUSTOM_ROLE_BASES, isPermission, KIOSK_ALLOWED, PERMISSION_LEVELS, PERMISSIONS, type Permission } from '../common/permissions';
import { PERMISSION_GROUPS, PERMISSION_INFO } from '../common/permission-info';
import { lockRbac, RBAC_TRANSACTION_TIMEOUT_MS } from '../org/rbac-lock';
import { PrismaService } from '../prisma/prisma.service';
import type { CloneCustomRoleDto, CreateCustomRoleDto, ResetRolePermissionsDto, SetRolePermissionsDto, UpdateCustomRoleDto } from './roles.dto';
import type { CatalogEntry, DeleteCustomRoleResponse, RoleMatrixEntry, RolePermissionChangeResponse, RolePermissionsResponse, RoleSummary } from './roles.response';

type Tx = Prisma.TransactionClient;
const SYSTEM_ROLES = Object.values(StaffRole) as StaffRole[];
// A custom role may not take a system role's name, in Arabic, English or code, so that the staff screen can
// never show a custom role as, say, the owner (security review, finding 7).
const RESERVED_NAMES = new Set([
  'OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK',
  'owner', 'branch manager', 'receptionist', 'accountant', 'trainer', 'kiosk',
  'المالك', 'مدير الفرع', 'موظف الاستقبال', 'المحاسب', 'المدرب', 'جهاز الكشك', 'الكشك', 'مالك',
].map((n) => n.toLowerCase()));

function assertNameAllowed(name: string): void {
  if (RESERVED_NAMES.has(name.trim().toLowerCase())) throw new UnprocessableEntityException('This name belongs to a system role');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A role addressed by the routes: a system role by name, or a live custom role by id.
type RoleRef =
  | { kind: 'SYSTEM'; role: StaffRole }
  | { kind: 'CUSTOM'; id: string; baseRole: StaffRole; name: string; description: string | null };

type SettingRow = { id: string; role: StaffRole | null; customRoleId: string | null; branchId: string | null; permission: string; granted: boolean };

function owner(ref: RoleRef): { role: StaffRole | null; customRoleId: string | null } {
  return ref.kind === 'SYSTEM' ? { role: ref.role, customRoleId: null } : { role: null, customRoleId: ref.id };
}

// Every permission, in screen order: by group, then in code order within the group, each with its explanation.
export function catalogEntries(): CatalogEntry[] {
  const order = new Map(PERMISSION_GROUPS.map((g, i) => [g.key, i]));
  return PERMISSIONS.map((code) => ({
    code,
    level: PERMISSION_LEVELS[code],
    kioskAllowed: KIOSK_ALLOWED.includes(code),
    ...PERMISSION_INFO[code],
  })).sort((a, b) => (order.get(a.group) ?? 0) - (order.get(b.group) ?? 0));
}

function assignmentFor(ref: RoleRef, branchId: string | null): AssignmentLike {
  return ref.kind === 'SYSTEM' ? { role: ref.role, branchId } : { role: ref.baseRole, branchId, customRoleId: ref.id };
}

// SEC-RBAC-01 §6.1, §7. Every write needs role.manage (organization level, checked by the guard), takes the RBAC
// lock (§6.6), writes a history row for every settings row it changes (§4.2) and an audit record.
@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listRoles(): Promise<RoleSummary[]> {
    const [customRoles, settings, holders] = await Promise.all([
      this.prisma.customRole.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'asc' } }),
      this.prisma.rolePermissionSetting.findMany({ select: { id: true, role: true, customRoleId: true, branchId: true, permission: true, granted: true } }),
      this.prisma.staffAssignment.findMany({ select: { userId: true, role: true, customRoleId: true }, distinct: ['userId', 'role', 'customRoleId'] }),
    ]);
    const refs: RoleRef[] = [
      ...SYSTEM_ROLES.map((role): RoleRef => ({ kind: 'SYSTEM', role })),
      ...customRoles.map((r): RoleRef => ({ kind: 'CUSTOM', id: r.id, baseRole: r.baseRole, name: r.name, description: r.description })),
    ];
    return refs.map((ref) => this.summary(ref, settings, holders));
  }

  async permissions(branchId?: string): Promise<RolePermissionsResponse> {
    if (branchId) await this.assertBranchExists(this.prisma, branchId);
    const [customRoles, settings, holders] = await Promise.all([
      this.prisma.customRole.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'asc' } }),
      this.prisma.rolePermissionSetting.findMany({ select: { id: true, role: true, customRoleId: true, branchId: true, permission: true, granted: true } }),
      this.prisma.staffAssignment.findMany({ select: { userId: true, role: true, customRoleId: true }, distinct: ['userId', 'role', 'customRoleId'] }),
    ]);
    const refs: RoleRef[] = [
      ...SYSTEM_ROLES.map((role): RoleRef => ({ kind: 'SYSTEM', role })),
      ...customRoles.map((r): RoleRef => ({ kind: 'CUSTOM', id: r.id, baseRole: r.baseRole, name: r.name, description: r.description })),
    ];
    return {
      branchId: branchId ?? null,
      groups: PERMISSION_GROUPS.map((g) => ({ ...g })),
      catalog: catalogEntries(),
      roles: refs.map((ref) => ({ ...this.summary(ref, settings, holders), permissions: this.matrix(ref, settings, branchId ?? null) })),
    };
  }

  async history(roleKey?: string, branchId?: string): Promise<RolePermissionChangeResponse[]> {
    const where: Prisma.RolePermissionChangeWhereInput = {};
    if (roleKey) {
      if ((SYSTEM_ROLES as string[]).includes(roleKey)) Object.assign(where, { role: roleKey as StaffRole, customRoleId: null });
      else if (UUID.test(roleKey)) where.customRoleId = roleKey;
      else throw new NotFoundException('Role not found');
    }
    if (branchId) where.branchId = branchId;
    return this.prisma.rolePermissionChange.findMany({ where, orderBy: { changedAt: 'desc' }, take: 500 });
  }

  async setPermissions(actor: StaffContext, roleKey: string, dto: SetRolePermissionsDto): Promise<RolePermissionsResponse> {
    const branchId = dto.branchId ?? null;
    await this.withLock(actor, async (tx) => {
      const ref = await this.editableRole(tx, roleKey);
      if (branchId) await this.assertBranchExists(tx, branchId);
      const seen = new Set<string>();
      const changes: { permission: Permission; before: boolean | null; after: boolean | null }[] = [];
      for (const change of dto.changes) {
        if (!isPermission(change.permission)) throw new BadRequestException(`Unknown permission ${change.permission}`);
        if (seen.has(change.permission)) throw new BadRequestException(`${change.permission} is listed twice`);
        seen.add(change.permission);
        this.assertSettable(ref, branchId, change.permission);
        const row = await this.findSetting(tx, ref, branchId, change.permission);
        const before = row?.granted ?? null;
        const after = change.granted;
        if (before === after) continue;
        if (after === null) await tx.rolePermissionSetting.delete({ where: { id: (row as SettingRow).id } });
        else if (row) await tx.rolePermissionSetting.update({ where: { id: row.id }, data: { granted: after, updatedById: actor.userId } });
        else await tx.rolePermissionSetting.create({ data: { ...owner(ref), branchId, permission: change.permission, granted: after, updatedById: actor.userId } });
        changes.push({ permission: change.permission, before, after });
      }
      await this.writeHistory(tx, ref, branchId, changes, 'EDIT', dto.reason, actor.userId);
      if (changes.length > 0) {
        await this.audit.record({ action: 'ROLE_PERMISSIONS_CHANGED', entity: 'role', entityId: ref.kind === 'CUSTOM' ? ref.id : null, branchId, data: { role: this.keyOf(ref), changes, reason: dto.reason } }, tx);
      }
    });
    return this.permissions(branchId ?? undefined);
  }

  async resetPermissions(actor: StaffContext, roleKey: string, dto: ResetRolePermissionsDto): Promise<RolePermissionsResponse> {
    const branchId = dto.branchId ?? null;
    await this.withLock(actor, async (tx) => {
      const ref = await this.editableRole(tx, roleKey);
      if (branchId) await this.assertBranchExists(tx, branchId);
      const rows = await tx.rolePermissionSetting.findMany({ where: { ...owner(ref), branchId } });
      if (rows.length === 0) return;
      await tx.rolePermissionSetting.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
      const changes = rows.map((r) => ({ permission: r.permission as Permission, before: r.granted, after: null }));
      await this.writeHistory(tx, ref, branchId, changes, 'RESET', dto.reason, actor.userId);
      await this.audit.record({ action: 'ROLE_PERMISSIONS_RESET', entity: 'role', entityId: ref.kind === 'CUSTOM' ? ref.id : null, branchId, data: { role: this.keyOf(ref), count: rows.length, reason: dto.reason } }, tx);
    });
    return this.permissions(branchId ?? undefined);
  }

  async createCustomRole(actor: StaffContext, dto: CreateCustomRoleDto): Promise<RoleSummary> {
    if (!CUSTOM_ROLE_BASES.includes(dto.baseRole)) throw new UnprocessableEntityException('A custom role is based on BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT or TRAINER');
    const id = await this.withLock(actor, async (tx) => {
      const source = dto.startFrom ? await this.anyRole(tx, dto.startFrom) : null;
      // The owner's permissions are never copied into a custom role (S1), and the kiosk is not a base (K1).
      if (source?.kind === 'SYSTEM' && (source.role === 'OWNER' || source.role === 'KIOSK')) {
        throw new UnprocessableEntityException('A custom role cannot start from the owner or kiosk role');
      }
      const role = await this.insertCustomRole(tx, actor, dto.name, dto.description ?? null, dto.baseRole);
      const ref: RoleRef = { kind: 'CUSTOM', id: role.id, baseRole: role.baseRole, name: role.name, description: role.description };
      if (source) await this.copySettings(tx, source, ref, 'START_FROM', actor.userId);
      await this.audit.record({ action: 'CUSTOM_ROLE_CREATED', entity: 'role', entityId: role.id, data: { name: role.name, baseRole: role.baseRole, startFrom: source ? this.keyOf(source) : null } }, tx);
      return role.id;
    });
    return this.summaryOf(id);
  }

  async cloneCustomRole(actor: StaffContext, id: string, dto: CloneCustomRoleDto): Promise<RoleSummary> {
    const newId = await this.withLock(actor, async (tx) => {
      const source = await this.customRole(tx, id);
      const role = await this.insertCustomRole(tx, actor, dto.name, source.description, source.baseRole);
      const ref: RoleRef = { kind: 'CUSTOM', id: role.id, baseRole: role.baseRole, name: role.name, description: role.description };
      await this.copySettings(tx, source, ref, 'CLONE', actor.userId);
      await this.audit.record({ action: 'CUSTOM_ROLE_CLONED', entity: 'role', entityId: role.id, data: { name: role.name, from: source.id } }, tx);
      return role.id;
    });
    return this.summaryOf(newId);
  }

  async updateCustomRole(actor: StaffContext, id: string, dto: UpdateCustomRoleDto): Promise<RoleSummary> {
    await this.withLock(actor, async (tx) => {
      const before = await this.customRole(tx, id);
      const data: { name?: string; description?: string | null } = {};
      if (dto.name !== undefined) {
        assertNameAllowed(dto.name);
        data.name = dto.name.trim();
      }
      if (dto.description !== undefined) data.description = dto.description;
      if (Object.keys(data).length === 0) return;
      try {
        await tx.customRole.update({ where: { id }, data });
      } catch (error) {
        throw this.nameConflict(error);
      }
      await this.audit.record({ action: 'CUSTOM_ROLE_UPDATED', entity: 'role', entityId: id, data: { before: { name: before.name, description: before.description }, after: data } }, tx);
    });
    return this.summaryOf(id);
  }

  // Only a role nobody holds can be deleted; otherwise 409 lists the holders. Soft delete: the history stays.
  async deleteCustomRole(actor: StaffContext, id: string): Promise<DeleteCustomRoleResponse> {
    await this.withLock(actor, async (tx) => {
      const role = await this.customRole(tx, id);
      const holders = await tx.staffAssignment.findMany({ where: { customRoleId: id }, select: { userId: true, user: { select: { fullName: true } } }, distinct: ['userId'] });
      if (holders.length > 0) {
        throw new ConflictException({ message: 'This role is still assigned', holders: holders.map((h) => ({ userId: h.userId, fullName: h.user.fullName })) });
      }
      const rows = await tx.rolePermissionSetting.findMany({ where: { customRoleId: id } });
      await this.writeHistory(tx, role, null, rows.filter((r) => r.branchId === null).map((r) => ({ permission: r.permission as Permission, before: r.granted, after: null })), 'DELETE', null, actor.userId);
      for (const branchId of new Set(rows.map((r) => r.branchId).filter((b): b is string => b !== null))) {
        await this.writeHistory(tx, role, branchId, rows.filter((r) => r.branchId === branchId).map((r) => ({ permission: r.permission as Permission, before: r.granted, after: null })), 'DELETE', null, actor.userId);
      }
      await tx.customRole.update({ where: { id }, data: { deletedAt: new Date(), deletedById: actor.userId } });
      await this.audit.record({ action: 'CUSTOM_ROLE_DELETED', entity: 'role', entityId: id, data: { name: role.name } }, tx);
    });
    return { deleted: true };
  }

  // ---------- helpers ----------

  // Takes the RBAC lock, then checks role.manage again from the database: the guard checked it before the
  // lock, and the owner may have withdrawn it in between (security review, finding 1).
  private withLock<T>(actor: StaffContext, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await lockRbac(tx);
      assertOrganizationLevel(await loadStaffContext(tx, actor.userId), 'role.manage');
      return work(tx);
    }, { timeout: RBAC_TRANSACTION_TIMEOUT_MS });
  }

  private keyOf(ref: RoleRef): string {
    return ref.kind === 'SYSTEM' ? ref.role : ref.id;
  }

  private async anyRole(tx: Tx, key: string): Promise<RoleRef> {
    if ((SYSTEM_ROLES as string[]).includes(key)) return { kind: 'SYSTEM', role: key as StaffRole };
    if (!UUID.test(key)) throw new NotFoundException('Role not found');
    return this.customRole(tx, key);
  }

  private async customRole(tx: Tx, id: string): Promise<Extract<RoleRef, { kind: 'CUSTOM' }>> {
    const row = UUID.test(id) ? await tx.customRole.findFirst({ where: { id, deletedAt: null } }) : null;
    if (!row) throw new NotFoundException('Role not found');
    return { kind: 'CUSTOM', id: row.id, baseRole: row.baseRole, name: row.name, description: row.description };
  }

  // S1: the OWNER role is not editable. K1: the kiosk only within its allow-list (assertSettable).
  private async editableRole(tx: Tx, key: string): Promise<RoleRef> {
    const ref = await this.anyRole(tx, key);
    if (ref.kind === 'SYSTEM' && ref.role === 'OWNER') throw new UnprocessableEntityException('The owner role always holds every permission');
    return ref;
  }

  private assertSettable(ref: RoleRef, branchId: string | null, permission: Permission): void {
    if (branchId !== null && PERMISSION_LEVELS[permission] !== 'BRANCH') {
      throw new UnprocessableEntityException(`${permission} is an organization-level permission and has no branch setting`);
    }
    if (ref.kind === 'SYSTEM' && ref.role === 'KIOSK' && !KIOSK_ALLOWED.includes(permission)) {
      throw new UnprocessableEntityException('حساب الكشك يعمل على جهاز متاح للجمهور: the kiosk cannot hold ' + permission);
    }
  }

  private async assertBranchExists(db: Tx | PrismaService, branchId: string): Promise<void> {
    if (!(await db.branch.findUnique({ where: { id: branchId }, select: { id: true } }))) throw new BadRequestException('Unknown branchId');
  }

  private findSetting(tx: Tx, ref: RoleRef, branchId: string | null, permission: Permission): Promise<SettingRow | null> {
    return tx.rolePermissionSetting.findFirst({ where: { ...owner(ref), branchId, permission } });
  }

  private async writeHistory(
    tx: Tx, ref: RoleRef, branchId: string | null,
    changes: { permission: Permission; before: boolean | null; after: boolean | null }[],
    operation: RolePermissionOperation, reason: string | null, changedById: string,
  ): Promise<void> {
    if (changes.length === 0) return;
    await tx.rolePermissionChange.createMany({
      data: changes.map((c) => ({ ...owner(ref), branchId, permission: c.permission, before: c.before, after: c.after, operation, reason, changedById })),
    });
  }

  private async insertCustomRole(tx: Tx, actor: StaffContext, name: string, description: string | null, baseRole: StaffRole) {
    assertNameAllowed(name);
    try {
      return await tx.customRole.create({ data: { name: name.trim(), description, baseRole, createdById: actor.userId } });
    } catch (error) {
      throw this.nameConflict(error);
    }
  }

  private nameConflict(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return new ConflictException('A role with this name already exists');
    return error;
  }

  // «ابدأ من» and clone: the new custom role gets the source's effective organization-level permissions as
  // organization rows, and the source's branch rows as they are. History rows record each one.
  private async copySettings(tx: Tx, source: RoleRef, target: Extract<RoleRef, { kind: 'CUSTOM' }>, operation: RolePermissionOperation, changedById: string): Promise<void> {
    const rows = await tx.rolePermissionSetting.findMany({ where: owner(source) });
    const settings = new RoleSettings(rows);
    const organization = PERMISSIONS.filter((p) => effectivePermission(assignmentFor(source, null), settings, null, p));
    const branchRows = rows.filter((r) => r.branchId !== null && isPermission(r.permission) && PERMISSION_LEVELS[r.permission] === 'BRANCH');
    if (organization.length > 0) {
      await tx.rolePermissionSetting.createMany({ data: organization.map((permission) => ({ customRoleId: target.id, branchId: null, permission, granted: true, updatedById: changedById })) });
      await this.writeHistory(tx, target, null, organization.map((permission) => ({ permission, before: null, after: true })), operation, null, changedById);
    }
    for (const branchId of new Set(branchRows.map((r) => r.branchId as string))) {
      const here = branchRows.filter((r) => r.branchId === branchId);
      await tx.rolePermissionSetting.createMany({ data: here.map((r) => ({ customRoleId: target.id, branchId, permission: r.permission, granted: r.granted, updatedById: changedById })) });
      await this.writeHistory(tx, target, branchId, here.map((r) => ({ permission: r.permission as Permission, before: null, after: r.granted })), operation, null, changedById);
    }
  }

  private async summaryOf(id: string): Promise<RoleSummary> {
    const found = (await this.listRoles()).find((r) => r.key === id);
    if (!found) throw new NotFoundException('Role not found');
    return found;
  }

  private summary(ref: RoleRef, settings: readonly SettingRow[], holders: readonly { userId: string; role: StaffRole; customRoleId: string | null }[]): RoleSummary {
    const mine = settings.filter((s) => (ref.kind === 'SYSTEM' ? s.role === ref.role && s.customRoleId === null : s.customRoleId === ref.id));
    const roleSettings = new RoleSettings(mine);
    const granted = PERMISSIONS.filter((p) => effectivePermission(assignmentFor(ref, null), roleSettings, null, p)).length;
    const holderIds = new Set(holders.filter((h) => (ref.kind === 'SYSTEM' ? h.role === ref.role && h.customRoleId === null : h.customRoleId === ref.id)).map((h) => h.userId));
    return {
      key: this.keyOf(ref),
      kind: ref.kind,
      name: ref.kind === 'SYSTEM' ? ref.role : ref.name,
      description: ref.kind === 'SYSTEM' ? null : ref.description,
      baseRole: ref.kind === 'SYSTEM' ? ref.role : ref.baseRole,
      editable: !(ref.kind === 'SYSTEM' && (ref.role === 'OWNER' || ref.role === 'KIOSK')),
      grantedCount: granted,
      holdersCount: holderIds.size,
    };
  }

  // The role's effective value of each permission at this level, and where it comes from (§5.2).
  private matrix(ref: RoleRef, settings: readonly SettingRow[], branchId: string | null): RoleMatrixEntry[] {
    const mine = settings.filter((s) => (ref.kind === 'SYSTEM' ? s.role === ref.role && s.customRoleId === null : s.customRoleId === ref.id));
    const roleSettings = new RoleSettings(mine);
    return PERMISSIONS.map((permission): RoleMatrixEntry => {
      const atBranch = branchId !== null && PERMISSION_LEVELS[permission] === 'BRANCH';
      const assignment = assignmentFor(ref, atBranch ? branchId : null);
      const granted = effectivePermission(assignment, roleSettings, atBranch ? branchId : null, permission);
      let source: RoleMatrixEntry['source'];
      if (ref.kind === 'SYSTEM' && ref.role === 'OWNER') source = 'OWNER';
      else if (ref.kind === 'SYSTEM' && ref.role === 'KIOSK' && !KIOSK_ALLOWED.includes(permission)) source = 'NOT_ALLOWED';
      else if (atBranch && roleSettings.branchValue(branchId as string, permission) !== undefined) source = 'BRANCH';
      else if (roleSettings.orgValue(permission) !== undefined) source = 'ORGANIZATION';
      else source = ref.kind === 'SYSTEM' ? 'DEFAULT' : 'NOT_GRANTED';
      return { permission, granted, source };
    });
  }
}
