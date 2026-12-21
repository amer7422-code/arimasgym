import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, type Gender, type StaffClassification, type StaffRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { hashPassword } from '../auth/password';
import { loadStaffContext, settingsFor } from '../auth/staff-loader';
import { hasPermission, narrowScopeToPermissions, resolveStaffContext, type StaffContext } from '../auth/staff-scope';
import { TokensService } from '../auth/tokens.service';
import { addDays, isValidTimeZone, todayIn } from '../common/dates';
import type { Permission } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';
import type { NotificationPreferenceDto, NotificationPreferencesResponse } from '../notifications/notifications.dto';
import { preferenceStates, RECEIVE_KIND_KEYS, type ReceiveKind } from '../notifications/notification-kinds';
import { EmployeesService } from '../hr/employees.service';
import { StaffTeamsService } from '../hr/teams.service';
import { OperatingCalendarRevisionService } from '../finance/operating-calendar-revision.service';
import type { AssignmentDto, CreateBranchDto, CreateStaffDto, RoleAccessQueryDto, UpdateBranchDto, UpdateStaffDto } from './org.dto';
import type { BranchResponse, ResetStaffPasswordResponse, RoleAccessResponse, StaffPhotoResponse, StaffResponse } from './org.response';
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

// HR-STAFF-02: the team memberships and HR profile shown with each staff member. Reads only; the HR tables are
// written by the HR services.
const TEAM_MEMBERSHIP_SELECT = { isLead: true, team: { select: { id: true, name: true, branchId: true } } } as const;
const EMPLOYEE_SUMMARY_SELECT = {
  id: true,
  employeeNo: true,
  employmentPeriods: {
    where: { endsOn: null },
    orderBy: { startsOn: 'desc' as const },
    take: 1,
    select: { placements: { where: { isPrimary: true, endsOn: null }, orderBy: { startsOn: 'desc' as const }, take: 1, select: { title: true } } },
  },
} as const;

const STAFF_SELECT = {
  id: true,
  fullName: true,
  phone: true,
  email: true,
  status: true,
  lastLoginAt: true,
  createdAt: true,
  gender: true,
  staffClassifications: true,
  defaultHomePage: true,
  staffPhoto: { select: { userId: true } },
  employeeProfile: { select: EMPLOYEE_SUMMARY_SELECT },
  staffTeamMemberships: { where: { team: { archivedAt: null } }, select: TEAM_MEMBERSHIP_SELECT },
  staffAssignments: { select: ASSIGNMENT_RESPONSE_SELECT },
} as const;

type StaffProfileData = {
  fullName?: string;
  phone?: string;
  email?: string | null;
  gender?: Gender | null;
  staffClassifications?: StaffClassification[];
  defaultHomePage?: string | null;
};
type StaffProfileRecord = Prisma.UserGetPayload<{ select: typeof STAFF_SELECT }>;

function toStaffResponse(row: StaffProfileRecord): StaffResponse {
  const placementTitle = row.employeeProfile?.employmentPeriods[0]?.placements[0]?.title ?? null;
  return {
    id: row.id,
    fullName: row.fullName,
    phone: row.phone,
    email: row.email,
    status: row.status,
    lastLoginAt: row.lastLoginAt,
    staffAssignments: row.staffAssignments,
    createdAt: row.createdAt,
    gender: row.gender,
    classifications: row.staffClassifications,
    defaultHomePage: row.defaultHomePage,
    hasPhoto: row.staffPhoto !== null,
    teams: row.staffTeamMemberships.map((m) => ({ id: m.team.id, name: m.team.name, branchId: m.team.branchId, isLead: m.isLead })),
    employee: row.employeeProfile ? { id: row.employeeProfile.id, employeeNo: row.employeeProfile.employeeNo, title: placementTitle } : null,
  };
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

@Injectable()
export class OrgService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tokens: TokensService,
    private readonly outbox: OutboxService,
    private readonly employees: EmployeesService,
    private readonly teams: StaffTeamsService,
    private readonly calendarHistory: OperatingCalendarRevisionService,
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

  async updateBranch(id: string, dto: UpdateBranchDto, actorId: string): Promise<BranchResponse> {
    return this.prisma.$transaction(async (tx) => {
      // Serialize branch activation/metadata changes with period automation and schedule edits.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 71031))`;
      const before = await tx.branch.findUnique({ where: { id }, select: BRANCH_SELECT });
      if (!before) throw new NotFoundException();
      if (dto.timezone && before.timezone !== dto.timezone) {
        const periodSettings = await tx.financialPeriodSettings.findUnique({ where: { branchId: id }, select: { mode: true } });
        if (periodSettings?.mode === 'AUTO_DAILY') {
          throw new ConflictException('Disable AUTO_DAILY before changing the branch timezone, then re-enable it with a verified effective date.');
        }
      }
      const after = await tx.branch.update({ where: { id }, data: dto, select: BRANCH_SELECT });
      if (before.timezone !== after.timezone) {
        await this.calendarHistory.appendCurrentSnapshot(tx, id, addDays(todayIn(after.timezone), 1), actorId, 'BRANCH_TIMEZONE_UPDATED', 'Branch timezone updated through branch settings.');
      }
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
      const rows = await tx.user.findMany({
        where: { staffAssignments: { some: assignmentScope } },
        select: {
          ...STAFF_SELECT,
          staffTeamMemberships: { where: { team: { archivedAt: null, ...assignmentScope } }, select: TEAM_MEMBERSHIP_SELECT },
          staffAssignments: { where: assignmentScope, select: ASSIGNMENT_RESPONSE_SELECT },
        },
        orderBy: { createdAt: 'asc' },
      });
      return rows.map(toStaffResponse);
    });
  }

  // HR-STAFF-02: the access a role would give in a branch, for the add-staff screen's preview and its list of home
  // pages. The same rules as giving the role: a non-owner asks only about a branch where they can add staff.
  async roleAccess(actor: StaffContext, query: RoleAccessQueryDto): Promise<RoleAccessResponse> {
    return this.prisma.$transaction(async (tx) => {
      const current = await loadStaffContext(tx, actor.userId);
      const branchId = query.branchId ?? null;
      if (!isOwner(current) && (!branchId || !hasPermission(current, 'staff.create', branchId) || !hasPermission(current, 'staff.manage', branchId))) {
        throw new ForbiddenException('branch is outside your scope');
      }
      const customRoleId = query.customRoleId ?? null;
      if (customRoleId !== null) {
        const custom = await tx.customRole.findFirst({ where: { id: customRoleId, deletedAt: null }, select: { baseRole: true } });
        if (!custom) throw new NotFoundException('Custom role not found');
        if (custom.baseRole !== query.role) throw new BadRequestException('role must be the custom role\'s base role');
      }
      const assignment = { role: query.role, branchId: query.role === 'OWNER' && customRoleId === null ? null : branchId, customRoleId };
      const settings = await settingsFor(tx, [assignment]);
      const permissions = resolveStaffContext('requested', [assignment], { settings }).permissions;
      return { permissions: [...permissions].sort() };
    });
  }

  // HR-STAFF-02: the staff member's photo, for anyone who can see them in the staff list.
  async getPhoto(actor: StaffContext, userId: string): Promise<StaffPhotoResponse> {
    const assignmentScope = actor.branchScope.kind === 'all' ? {} : { branchId: { in: actor.branchScope.branchIds } };
    const visible = await this.prisma.user.findFirst({ where: { id: userId, staffAssignments: { some: assignmentScope } }, select: { id: true } });
    if (!visible) throw new NotFoundException();
    const photo = await this.prisma.staffPhoto.findUnique({ where: { userId } });
    if (!photo) throw new NotFoundException('The staff member has no photo');
    return { image: photo.image, updatedAt: photo.updatedAt.toISOString() };
  }

  async setPhoto(actor: StaffContext, userId: string, image: string): Promise<StaffPhotoResponse> {
    return this.withRbacLock(async (tx) => {
      const { target } = await this.loadManageable(tx, actor, userId, 'staff.update');
      return this.savePhoto(tx, actor.userId, target.id, auditBranchId(target.staffAssignments), image);
    });
  }

  async setOwnPhoto(actor: StaffContext, image: string): Promise<StaffPhotoResponse> {
    return this.withRbacLock(async (tx) => {
      const current = await loadStaffContext(tx, actor.userId);
      if (!current.permissions.has('staff.self.update')) throw new ForbiddenException('Changing your own photo needs staff.self.update');
      const self = await tx.user.findUnique({ where: { id: actor.userId }, select: { staffAssignments: { select: { branchId: true } } } });
      if (!self || self.staffAssignments.length === 0) throw new NotFoundException();
      return this.savePhoto(tx, actor.userId, actor.userId, auditBranchId(self.staffAssignments), image);
    });
  }

  async removePhoto(actor: StaffContext, userId: string): Promise<{ removed: boolean }> {
    return this.withRbacLock(async (tx) => {
      const { target } = await this.loadManageable(tx, actor, userId, 'staff.update');
      const removed = await tx.staffPhoto.deleteMany({ where: { userId } });
      if (removed.count > 0) {
        await this.audit.record({ action: 'STAFF_PHOTO_REMOVED', entity: 'user', entityId: userId, branchId: auditBranchId(target.staffAssignments) }, tx);
      }
      return { removed: removed.count > 0 };
    });
  }

  private async savePhoto(tx: Prisma.TransactionClient, actorId: string, userId: string, branchId: string | null, image: string): Promise<StaffPhotoResponse> {
    const saved = await tx.staffPhoto.upsert({
      where: { userId },
      create: { userId, image, updatedById: actorId },
      update: { image, updatedById: actorId },
    });
    // The audit row says the photo changed; the picture itself is not copied there.
    await this.audit.record({ action: 'STAFF_PHOTO_UPDATED', entity: 'user', entityId: userId, branchId }, tx);
    return { image: saved.image, updatedAt: saved.updatedAt.toISOString() };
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
        const classifications = [...new Set(dto.classifications ?? [])];
        // HR-STAFF-02: the HR switch on the add-staff screen. Checked before anything is written.
        let employeeBranchId: string | null = null;
        if (dto.employee) {
          if (assignments.some((a) => a.role === 'KIOSK')) throw new BadRequestException('A kiosk account cannot be added to HR');
          employeeBranchId = dto.employee.branchId ?? assignments.find((a) => a.branchId !== null)?.branchId ?? null;
          if (!employeeBranchId) throw new BadRequestException('Choose the employee\'s main branch');
          const branchOfAccount = employeeBranchId;
          if (!assignments.some((a) => a.branchId === null || a.branchId === branchOfAccount)) {
            throw new BadRequestException('The main branch must be one of the account\'s branches');
          }
          if (!hasPermission(current, 'hr.employee.manage', branchOfAccount)) {
            throw new ForbiddenException('Adding the employee to HR needs the permission to manage employee profiles in that branch');
          }
        }
        const user = await tx.user.create({
          data: {
            fullName: dto.fullName, phone, email, passwordHash, mustChangePassword: true,
            gender: dto.gender ?? null,
            staffClassifications: classifications,
            defaultHomePage: dto.defaultHomePage ?? null,
            staffAssignments: { create: assignments },
            ...(dto.photo ? { staffPhoto: { create: { image: dto.photo, updatedById: actor.userId } } } : {}),
          },
          select: { id: true },
        });
        if (dto.employee && employeeBranchId) {
          await this.employees.createForNewStaffInTransaction(tx, {
            fullName: dto.fullName, userId: user.id, branchId: employeeBranchId, title: dto.employee.title, startsOn: dto.employee.startsOn,
          });
        }
        if (dto.teamId) {
          await this.teams.addMemberInTransaction(tx, current, { teamId: dto.teamId, userId: user.id, isLead: classifications.includes('TEAM_LEAD') });
        }
        await this.audit.record({
          action: 'STAFF_CREATED', entity: 'user', entityId: user.id, branchId: auditBranchId(assignments),
          data: { assignments, classifications, withPhoto: Boolean(dto.photo), withEmployeeProfile: Boolean(dto.employee), teamId: dto.teamId ?? null },
        }, tx);
        await this.outbox.append(tx, {
          eventType: 'identity.staff.created', aggregateType: 'user', aggregateId: user.id,
          branchId: auditBranchId(assignments),
          payload: { userId: user.id, assignments, branchIds: [...new Set(assignments.map((a) => a.branchId).filter((id): id is string => id !== null))] },
        });
        return toStaffResponse(await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: STAFF_SELECT }));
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
      return toStaffResponse(updated);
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
    // HR-STAFF-02: classifications decide which lists a person appears in (the trainer picker, team leads), so only
    // someone who manages the account changes them.
    if (dto.classifications !== undefined) throw new ForbiddenException('Your own classifications are changed by whoever manages your account');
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
    if (dto.gender !== undefined) data.gender = dto.gender;
    if (dto.classifications !== undefined) data.staffClassifications = [...new Set(dto.classifications)];
    if (dto.defaultHomePage !== undefined) data.defaultHomePage = dto.defaultHomePage;
    return data;
  }

  private async persistStaffProfile(tx: Prisma.TransactionClient, target: StaffProfileRecord, data: StaffProfileData): Promise<StaffResponse> {
    const changed = Object.keys(data).filter((key) => !sameValue(data[key as keyof StaffProfileData], target[key as keyof StaffProfileRecord]));
    if (changed.length === 0) return toStaffResponse(target);
    const updated = await tx.user.update({ where: { id: target.id }, data, select: STAFF_SELECT });
    // HR-EDIT-08: the employee profile keeps the account's name, so HR screens never show an old name.
    if (data.fullName !== undefined && changed.includes('fullName')) {
      await this.employees.renameForStaffInTransaction(tx, target.id, data.fullName);
    }
    // A staff member who is no longer classified as team lead stops leading their teams.
    if (data.staffClassifications && target.staffClassifications.includes('TEAM_LEAD') && !data.staffClassifications.includes('TEAM_LEAD')) {
      await this.teams.clearLeadInTransaction(tx, target.id);
    }
    const pick = (user: StaffProfileRecord) => Object.fromEntries(changed.map((key) => [key, user[key as keyof StaffProfileRecord]]));
    const branchId = auditBranchId(target.staffAssignments);
    await this.audit.record({ action: 'STAFF_UPDATED', entity: 'user', entityId: target.id, branchId, data: { before: pick(target), after: pick(updated) } }, tx);
    await this.outbox.append(tx, {
      eventType: 'identity.staff.profile_updated', aggregateType: 'user', aggregateId: target.id,
      branchId, payload: { userId: target.id, changedFieldNames: changed },
    });
    return toStaffResponse(updated);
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
      return toStaffResponse(updated);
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
