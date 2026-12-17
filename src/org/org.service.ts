import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, type StaffRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { hashPassword } from '../auth/password';
import { loadStaffContext, settingsFor } from '../auth/staff-loader';
import { hasPermission, narrowScopeToPermissions, resolveStaffContext, type StaffContext } from '../auth/staff-scope';
import { TokensService } from '../auth/tokens.service';
import { isValidTimeZone } from '../common/dates';
import type { Permission } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';
import type { NotificationPreferenceDto, NotificationPreferencesResponse } from '../notifications/notifications.dto';
import { preferenceStates, RECEIVE_KIND_KEYS, type ReceiveKind } from '../notifications/notification-kinds';
import type { AssignmentDto, CreateBranchDto, CreateStaffDto, UpdateBranchDto, UpdateStaffDto } from './org.dto';
import type { BranchResponse, ResetStaffPasswordResponse, StaffResponse } from './org.response';
import { lockRbac, RBAC_TRANSACTION_TIMEOUT_MS } from './rbac-lock';
import { grantRefusal, isOwner, kioskRefusal, manageRefusal, type RequestedAssignment } from './staff-rules';

const BRANCH_SELECT = { id: true, code: true, name: true, timezone: true, currency: true, address: true, phone: true, isActive: true } as const;
function auditBranchId(assignments: readonly { branchId: string | null }[]): string | null {
  return assignments.find((assignment) => assignment.branchId !== null)?.branchId ?? null;
}

const ASSIGNMENT_RESPONSE_SELECT = {
  role: true,
  branchId: true,
  branch: { select: { code: true, name: true } },
  customRoleId: true,
  customRole: { select: { name: true } },
} as const;

const STAFF_SELECT = {
  id: true,
  fullName: true,
  phone: true,
  email: true,
  status: true,
  lastLoginAt: true,
  staffAssignments: { select: ASSIGNMENT_RESPONSE_SELECT },
} as const;

type StaffProfileData = { fullName?: string; phone?: string; email?: string | null };
type StaffProfileRecord = Prisma.UserGetPayload<{ select: typeof STAFF_SELECT }>;

@Injectable()
export class OrgService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tokens: TokensService,
    private readonly outbox: OutboxService,
  ) {}

  // ---------- Branches ----------

  listBranches(staff: StaffContext, includeInactive: boolean): Promise<BranchResponse[]> {
    return this.prisma.branch.findMany({
      where: {
        ...(staff.branchScope.kind === 'all' ? {} : { id: { in: staff.branchScope.branchIds } }),
        ...(includeInactive ? {} : { isActive: true }),
      },
      select: BRANCH_SELECT,
      orderBy: { code: 'asc' },
    });
  }

  async createBranch(dto: CreateBranchDto): Promise<BranchResponse> {
    const timezone = dto.timezone ?? 'Africa/Khartoum';
    if (!isValidTimeZone(timezone)) throw new BadRequestException('timezone is not a valid IANA time zone');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const branch = await tx.branch.create({
          data: { code: dto.code, name: dto.name, timezone, currency: dto.currency ?? 'SDG', address: dto.address, phone: dto.phone },
          select: BRANCH_SELECT,
        });
        await this.audit.record({ action: 'BRANCH_CREATED', entity: 'branch', entityId: branch.id, branchId: branch.id, data: { code: branch.code } }, tx);
        await this.outbox.append(tx, {
          eventType: 'organization.branch.created', aggregateType: 'branch', aggregateId: branch.id,
          branchId: branch.id,
          payload: { branchId: branch.id, code: branch.code, currency: branch.currency, timezone: branch.timezone },
        });
        return branch;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Branch code already exists');
      throw error;
    }
  }

  async updateBranch(id: string, dto: UpdateBranchDto): Promise<BranchResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.branch.findUnique({ where: { id }, select: BRANCH_SELECT });
      if (!before) throw new NotFoundException();
      const after = await tx.branch.update({ where: { id }, data: dto, select: BRANCH_SELECT });
      await this.audit.record({ action: 'BRANCH_UPDATED', entity: 'branch', entityId: id, branchId: id, data: { before, after } }, tx);
      const changedFieldNames = Object.keys(dto).filter((key) => before[key as keyof typeof before] !== after[key as keyof typeof after]);
      if (changedFieldNames.length > 0) {
        await this.outbox.append(tx, {
          eventType: 'organization.branch.updated', aggregateType: 'branch', aggregateId: id,
          branchId: id, payload: { branchId: id, changedFieldNames },
        });
      }
      return after;
    });
  }

  // ---------- Staff ----------
  // SEC-RBAC-01 §6. Every staff action takes the RBAC lock, then recomputes the actor's and the target's effective
  // permissions from the database inside the transaction, so a role edited a moment ago is already taken into
  // account, and the last-owner check cannot race another owner's removal.

  async listStaff(actor: StaffContext): Promise<StaffResponse[]> {
    return this.withRbacLock(async (tx) => {
      const current = await loadStaffContext(tx, actor.userId);
      if (!current.permissions.has('staff.read')) throw new ForbiddenException();
      const scoped = narrowScopeToPermissions(current, ['staff.read']);
      const assignmentScope = scoped.branchScope.kind === 'all' ? {} : { branchId: { in: scoped.branchScope.branchIds } };
      return tx.user.findMany({
        where: { staffAssignments: { some: assignmentScope } },
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          status: true,
          lastLoginAt: true,
          staffAssignments: { where: assignmentScope, select: ASSIGNMENT_RESPONSE_SELECT },
        },
        orderBy: { createdAt: 'asc' },
      });
    });
  }

  async createStaff(actor: StaffContext, dto: CreateStaffDto): Promise<StaffResponse> {
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new BadRequestException('phone must be in international format, e.g. +249912345678');
    const email = dto.email?.toLowerCase() ?? null;
    const passwordHash = await hashPassword(dto.password);
    try {
      return await this.withRbacLock(async (tx) => {
        const current = await loadStaffContext(tx, actor.userId);
        // HR-RBAC-01: staff.create is needed in every branch the new account is given, on top of the assign rules.
        if (!isOwner(current) && dto.assignments.some((a) => !a.branchId || !hasPermission(current, 'staff.create', a.branchId))) {
          throw new ForbiddenException('branch is outside your scope');
        }
        const assignments = await this.checkGrantable(tx, current, dto.assignments);
        const user = await tx.user.create({
          data: { fullName: dto.fullName, phone, email, passwordHash, mustChangePassword: true, staffAssignments: { create: assignments } },
          select: STAFF_SELECT,
        });
        await this.audit.record({ action: 'STAFF_CREATED', entity: 'user', entityId: user.id, branchId: auditBranchId(assignments), data: { assignments } }, tx);
        await this.outbox.append(tx, {
          eventType: 'identity.staff.created', aggregateType: 'user', aggregateId: user.id,
          branchId: auditBranchId(assignments),
          payload: { userId: user.id, assignments, branchIds: [...new Set(assignments.map((a) => a.branchId).filter((id): id is string => id !== null))] },
        });
        return user;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A user with this phone or email already exists');
      }
      throw error;
    }
  }

  async setAssignments(actor: StaffContext, userId: string, requested: AssignmentDto[]): Promise<StaffResponse> {
    return this.withRbacLock(async (tx) => {
      const { current, target } = await this.loadManageable(tx, actor, userId);
      const assignments = await this.checkGrantable(tx, current, requested);
      if (target.id === actor.userId) throw new ForbiddenException('You cannot change your own roles');
      await this.ensureOwnerRemains(tx, userId, assignments.some((a) => a.role === 'OWNER' && !a.customRoleId));

      await tx.staffAssignment.deleteMany({ where: { userId } });
      await tx.staffAssignment.createMany({ data: assignments.map((a) => ({ ...a, userId })) });
      const updated = await tx.user.update({
        where: { id: userId },
        data: { sessionVersion: { increment: 1 } },
        select: STAFF_SELECT,
      });
      await this.tokens.revokeAllForUser(userId, undefined, tx);
      const beforeAssignments = target.staffAssignments.map((a) => ({ role: a.role, branchId: a.branchId, customRoleId: a.customRoleId }));
      await this.audit.record({
        action: 'STAFF_ASSIGNMENTS_CHANGED',
        entity: 'user',
        entityId: userId,
        branchId: auditBranchId(assignments) ?? auditBranchId(target.staffAssignments),
        data: { before: beforeAssignments, after: assignments },
      }, tx);
      const key = (a: { role: string; branchId: string | null; customRoleId: string | null }) => a.role + ':' + (a.branchId ?? 'organization') + ':' + (a.customRoleId ?? 'system');
      const beforeKeys = new Set(beforeAssignments.map(key));
      const afterKeys = new Set(assignments.map(key));
      await this.outbox.append(tx, {
        eventType: 'identity.staff.assignments_changed', aggregateType: 'user', aggregateId: userId,
        branchId: auditBranchId(assignments) ?? auditBranchId(target.staffAssignments),
        payload: {
          userId,
          addedAssignments: assignments.filter((a) => !beforeKeys.has(key(a))),
          removedAssignments: beforeAssignments.filter((a) => !afterKeys.has(key(a))),
        },
      });
      return updated;
    });
  }

  // NOTIF-RBAC-01: which alerts an employee receives and the exceptions set for them. Same reach as editing the
  // employee's profile: staff.update with staff.manage in every branch of the employee, never one's own account.
  async notificationPreferences(actor: StaffContext, userId: string): Promise<NotificationPreferencesResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.loadManageable(tx, actor, userId, 'staff.update');
      return this.notificationPreferenceState(tx, userId);
    });
  }

  async setNotificationPreferences(actor: StaffContext, userId: string, preferences: NotificationPreferenceDto[]): Promise<NotificationPreferencesResponse> {
    if (new Set(preferences.map((p) => p.kind)).size !== preferences.length) throw new BadRequestException('Each alert kind may appear once');
    return this.withRbacLock(async (tx) => {
      const { target } = await this.loadManageable(tx, actor, userId, 'staff.update');
      const before = await this.notificationOverrides(tx, userId);
      for (const { kind, mode } of preferences) {
        if (mode === 'ROLE') await tx.staffNotificationPreference.deleteMany({ where: { userId, kind } });
        else await tx.staffNotificationPreference.upsert({
          where: { userId_kind: { userId, kind } },
          create: { userId, kind, enabled: mode === 'ON', updatedById: actor.userId },
          update: { enabled: mode === 'ON', updatedById: actor.userId },
        });
      }
      const after = await this.notificationOverrides(tx, userId);
      await this.audit.record({ action: 'STAFF_NOTIFICATIONS_UPDATED', entity: 'user', entityId: target.id, branchId: auditBranchId(target.staffAssignments), data: { before: Object.fromEntries(before), after: Object.fromEntries(after) } }, tx);
      return this.notificationPreferenceState(tx, userId);
    });
  }

  private async notificationOverrides(tx: Prisma.TransactionClient, userId: string): Promise<Map<ReceiveKind, boolean>> {
    const rows = await tx.staffNotificationPreference.findMany({ where: { userId }, select: { kind: true, enabled: true } });
    const map = new Map<ReceiveKind, boolean>();
    for (const row of rows) if ((RECEIVE_KIND_KEYS as readonly string[]).includes(row.kind)) map.set(row.kind as ReceiveKind, row.enabled);
    return map;
  }

  private async notificationPreferenceState(tx: Prisma.TransactionClient, userId: string): Promise<NotificationPreferencesResponse> {
    const context = await loadStaffContext(tx, userId);
    return { items: preferenceStates(context, await this.notificationOverrides(tx, userId)) };
  }

  // Administrative updates apply to another manageable account only. Own-profile changes use /staff/me.
  async updateStaff(actor: StaffContext, userId: string, dto: UpdateStaffDto): Promise<StaffResponse> {
    const data = this.staffProfileData(dto);
    try {
      return await this.withRbacLock(async (tx) => {
        const { target } = await this.loadManageable(tx, actor, userId, 'staff.update');
        if (target.id === actor.userId) throw new ForbiddenException('Use PATCH /staff/me to update your own profile');
        return this.persistStaffProfile(tx, target, data);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A user with this phone or email already exists');
      }
      throw error;
    }
  }

  // Identity is derived only from the authenticated staff context, never from a path/body user id.
  async updateOwnStaffProfile(actor: StaffContext, dto: UpdateStaffDto): Promise<StaffResponse> {
    const data = this.staffProfileData(dto);
    try {
      return await this.withRbacLock(async (tx) => {
        const current = await loadStaffContext(tx, actor.userId);
        if (!current.permissions.has('staff.self.update')) {
          throw new ForbiddenException('Editing your own profile needs staff.self.update');
        }
        const target = await tx.user.findUnique({ where: { id: actor.userId }, select: STAFF_SELECT });
        if (!target || target.staffAssignments.length === 0) throw new NotFoundException();
        return this.persistStaffProfile(tx, target, data);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A user with this phone or email already exists');
      }
      throw error;
    }
  }

  private staffProfileData(dto: UpdateStaffDto): StaffProfileData {
    const data: StaffProfileData = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName;
    if (dto.phone !== undefined) {
      const phone = normalizePhone(dto.phone);
      if (!phone) throw new BadRequestException('phone must be in international format, e.g. +249912345678');
      data.phone = phone;
    }
    if (dto.email !== undefined) data.email = dto.email === null ? null : dto.email.toLowerCase();
    return data;
  }

  private async persistStaffProfile(tx: Prisma.TransactionClient, target: StaffProfileRecord, data: StaffProfileData): Promise<StaffResponse> {
    const changed = Object.keys(data).filter((key) => data[key as keyof StaffProfileData] !== target[key as keyof StaffProfileRecord]);
    if (changed.length === 0) return target;
    const updated = await tx.user.update({ where: { id: target.id }, data, select: STAFF_SELECT });
    const pick = (user: StaffProfileRecord) => Object.fromEntries(changed.map((key) => [key, user[key as keyof StaffProfileRecord]]));
    const branchId = auditBranchId(target.staffAssignments);
    await this.audit.record({ action: 'STAFF_UPDATED', entity: 'user', entityId: target.id, branchId, data: { before: pick(target), after: pick(updated) } }, tx);
    await this.outbox.append(tx, {
      eventType: 'identity.staff.profile_updated', aggregateType: 'user', aggregateId: target.id,
      branchId, payload: { userId: target.id, changedFieldNames: changed },
    });
    return updated;
  }

  // Sets a temporary password for another staff member and ends all their sessions.
  // Your own password goes through POST /auth/password, which asks for the current one.
  async resetPassword(actor: StaffContext, userId: string, password: string): Promise<ResetStaffPasswordResponse> {
    const passwordHash = await hashPassword(password);
    await this.withRbacLock(async (tx) => {
      const { target } = await this.loadManageable(tx, actor, userId, 'staff.password.reset');
      if (target.id === actor.userId) throw new ForbiddenException('Use POST /auth/password to change your own password');
      await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: true, sessionVersion: { increment: 1 } } });
      await this.tokens.revokeAllForUser(userId, undefined, tx);
      await this.audit.record({ action: 'STAFF_PASSWORD_RESET', entity: 'user', entityId: userId, branchId: auditBranchId(target.staffAssignments) }, tx);
    });
    return { ok: true };
  }

  async setStatus(actor: StaffContext, userId: string, status: 'ACTIVE' | 'DISABLED'): Promise<StaffResponse> {
    return this.withRbacLock(async (tx) => {
      const { target } = await this.loadManageable(tx, actor, userId, 'staff.status');
      if (target.id === actor.userId) throw new ForbiddenException('You cannot disable yourself');
      if (status === 'DISABLED') await this.ensureOwnerRemains(tx, userId, false);
      const updated = await tx.user.update({ where: { id: userId }, data: { status, sessionVersion: { increment: 1 } }, select: STAFF_SELECT });
      await this.tokens.revokeAllForUser(userId, undefined, tx);
      await this.audit.record({ action: status === 'DISABLED' ? 'STAFF_DISABLED' : 'STAFF_ENABLED', entity: 'user', entityId: userId, branchId: auditBranchId(target.staffAssignments), data: { before: target.status, after: updated.status } }, tx);
      return updated;
    });
  }

  // One transaction-level lock for every role and staff change (§6.6). These are rare admin actions.
  private withRbacLock<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await lockRbac(tx);
      return work(tx);
    }, { timeout: RBAC_TRANSACTION_TIMEOUT_MS });
  }

  // Management is strictly for another account. Self-service is handled by updateOwnStaffProfile.
  private async loadManageable(tx: Prisma.TransactionClient, actor: StaffContext, userId: string, action?: Permission) {
    const target = await tx.user.findUnique({ where: { id: userId }, select: STAFF_SELECT });
    if (!target || target.staffAssignments.length === 0) throw new NotFoundException();
    if (target.id === actor.userId) throw new ForbiddenException('Use the dedicated self-service route');
    const current = await loadStaffContext(tx, actor.userId);
    const targetContext = await loadStaffContext(tx, userId);
    const targetAssignments = target.staffAssignments.map((a) => ({ role: a.role, branchId: a.branchId, customRoleId: a.customRoleId }));
    if (manageRefusal(current, targetContext, targetAssignments) !== null) throw new NotFoundException();
    // HR-RBAC-01: the action's own permission must be held in every branch of the target, as staff.manage is.
    // manageRefusal already leaves all-branch targets to the owner, so every branchId here is set.
    if (action !== undefined && !isOwner(current)) {
      const needed: Permission = action;
      if (targetAssignments.some((a) => a.branchId === null || !hasPermission(current, needed, a.branchId))) throw new NotFoundException();
    }
    return { current, target };
  }

  // §6.3, for each requested assignment.
  private async checkGrantable(tx: Prisma.TransactionClient, actor: StaffContext, requested: AssignmentDto[]): Promise<{ role: StaffRole; branchId: string | null; customRoleId: string | null }[]> {
    const result: RequestedAssignment[] = [];
    const seen = new Set<string>();
    // Authorization before anything that reads custom roles, so a refusal reveals nothing about them
    // (security review, finding 8). The full rules run below.
    if (!isOwner(actor)) {
      for (const a of requested) {
        if (!a.branchId || !hasPermission(actor, 'staff.manage', a.branchId)) throw new ForbiddenException('branch is outside your scope');
      }
    }
    const customRoleIds = [...new Set(requested.map((a) => a.customRoleId).filter((id): id is string => Boolean(id)))];
    const customRoles = customRoleIds.length === 0 ? [] : await tx.customRole.findMany({ where: { id: { in: customRoleIds }, deletedAt: null }, select: { id: true, baseRole: true } });
    const baseOf = new Map(customRoles.map((r) => [r.id, r.baseRole]));
    for (const a of requested) {
      const customRoleId = a.customRoleId ?? null;
      if (customRoleId !== null) {
        const base = baseOf.get(customRoleId);
        if (!base) throw new NotFoundException('Custom role not found');
        if (base !== a.role) throw new BadRequestException('role must be the custom role\'s base role');
      }
      const branchId = a.role === 'OWNER' && customRoleId === null ? null : (a.branchId ?? null);
      const key = `${a.role}:${branchId}:${customRoleId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ role: a.role, branchId, customRoleId });
    }
    const kiosk = kioskRefusal(result);
    if (kiosk) throw new UnprocessableEntityException(kiosk);
    const settings = await settingsFor(tx, result);
    for (const a of result) {
      const grants = resolveStaffContext('requested', [a], { settings }).permissions;
      const refusal = grantRefusal(actor, a, grants);
      if (refusal) throw new ForbiddenException(refusal);
    }
    const branchIds = result.map((a) => a.branchId).filter((id): id is string => id !== null);
    if (branchIds.length > 0) {
      const found = await tx.branch.count({ where: { id: { in: [...new Set(branchIds)] }, isActive: true } });
      if (found !== new Set(branchIds).size) throw new BadRequestException('Unknown or inactive branch in assignments');
    }
    return result;
  }

  // P1: removing or disabling an owner must never leave the organization with no active owner. Runs inside the
  // transaction, under the RBAC lock, so two owners removing each other at once leave one.
  private async ensureOwnerRemains(tx: Prisma.TransactionClient, userId: string, userStaysOwner: boolean): Promise<void> {
    if (userStaysOwner) return;
    const isOwnerNow = await tx.staffAssignment.count({ where: { role: 'OWNER', customRoleId: null, userId } });
    if (isOwnerNow === 0) return;
    const otherOwners = await tx.staffAssignment.count({
      where: { role: 'OWNER', customRoleId: null, userId: { not: userId }, user: { status: 'ACTIVE' } },
    });
    if (otherOwners === 0) throw new ConflictException('The last active owner cannot be removed or disabled');
  }
}
