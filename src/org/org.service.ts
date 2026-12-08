import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type StaffRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { normalizePhone } from '../auth/identity';
import { hashPassword } from '../auth/password';
import { canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { TokensService } from '../auth/tokens.service';
import { isValidTimeZone } from '../common/dates';
import { OWNER_ONLY_ROLES } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';
import type { AssignmentDto, CreateBranchDto, CreateStaffDto, UpdateBranchDto, UpdateStaffDto } from './org.dto';
import type { BranchResponse, ResetStaffPasswordResponse, StaffResponse } from './org.response';

const BRANCH_SELECT = { id: true, code: true, name: true, timezone: true, currency: true, address: true, phone: true, isActive: true } as const;
function auditBranchId(assignments: readonly { branchId: string | null }[]): string | null {
  return assignments.find((assignment) => assignment.branchId !== null)?.branchId ?? null;
}

const STAFF_SELECT = {
  id: true,
  fullName: true,
  phone: true,
  email: true,
  status: true,
  lastLoginAt: true,
  staffAssignments: { select: { role: true, branchId: true, branch: { select: { code: true, name: true } } } },
} as const;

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

  async listStaff(staff: StaffContext): Promise<StaffResponse[]> {
    const assignmentScope = staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } };
    return this.prisma.user.findMany({
      where: { staffAssignments: { some: assignmentScope } },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        status: true,
        lastLoginAt: true,
        staffAssignments: {
          where: assignmentScope,
          select: { role: true, branchId: true, branch: { select: { code: true, name: true } } },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createStaff(actor: StaffContext, dto: CreateStaffDto): Promise<StaffResponse> {
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new BadRequestException('phone must be in international format, e.g. +249912345678');
    const assignments = await this.checkGrantable(actor, dto.assignments);
    const email = dto.email?.toLowerCase() ?? null;
    const passwordHash = await hashPassword(dto.password);
    try {
      return await this.prisma.$transaction(async (tx) => {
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
    const target = await this.loadManageable(actor, userId);
    const assignments = await this.checkGrantable(actor, requested);
    if (target.id === actor.userId) throw new ForbiddenException('You cannot change your own roles');
    await this.ensureOwnerRemains(userId, assignments.some((a) => a.role === 'OWNER'));

    return this.prisma.$transaction(async (tx) => {
      await tx.staffAssignment.deleteMany({ where: { userId } });
      await tx.staffAssignment.createMany({ data: assignments.map((a) => ({ ...a, userId })) });
      const updated = await tx.user.update({
        where: { id: userId },
        data: { sessionVersion: { increment: 1 } },
        select: STAFF_SELECT,
      });
      await this.tokens.revokeAllForUser(userId, undefined, tx);
      await this.audit.record({
        action: 'STAFF_ASSIGNMENTS_CHANGED',
        entity: 'user',
        entityId: userId,
        branchId: auditBranchId(assignments) ?? auditBranchId(target.staffAssignments),
        data: { before: target.staffAssignments.map((a) => ({ role: a.role, branchId: a.branchId })), after: assignments },
      }, tx);
      const beforeAssignments = target.staffAssignments.map((a) => ({ role: a.role, branchId: a.branchId }));
      const key = (a: { role: string; branchId: string | null }) => a.role + ':' + (a.branchId ?? 'organization');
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

  // Name, phone and email. The owner may also edit their own; nobody edits a user they cannot manage.
  async updateStaff(actor: StaffContext, userId: string, dto: UpdateStaffDto): Promise<StaffResponse> {
    const target = await this.loadManageable(actor, userId);
    const data: { fullName?: string; phone?: string; email?: string | null } = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName;
    if (dto.phone !== undefined) {
      const phone = normalizePhone(dto.phone);
      if (!phone) throw new BadRequestException('phone must be in international format, e.g. +249912345678');
      data.phone = phone;
    }
    if (dto.email !== undefined) data.email = dto.email === null ? null : dto.email.toLowerCase();
    const changed = Object.keys(data).filter((k) => data[k as keyof typeof data] !== target[k as keyof typeof target]);
    if (changed.length === 0) return target;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({ where: { id: userId }, data, select: STAFF_SELECT });
        const pick = (u: typeof target) => Object.fromEntries(changed.map((k) => [k, u[k as keyof typeof u]]));
        const branchId = auditBranchId(target.staffAssignments);
        await this.audit.record({ action: 'STAFF_UPDATED', entity: 'user', entityId: userId, branchId, data: { before: pick(target), after: pick(updated) } }, tx);
        await this.outbox.append(tx, {
          eventType: 'identity.staff.profile_updated', aggregateType: 'user', aggregateId: userId,
          branchId, payload: { userId, changedFieldNames: changed },
        });
        return updated;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A user with this phone or email already exists');
      }
      throw error;
    }
  }

  // Sets a temporary password for another staff member and ends all their sessions.
  // Your own password goes through POST /auth/password, which asks for the current one.
  async resetPassword(actor: StaffContext, userId: string, password: string): Promise<ResetStaffPasswordResponse> {
    const target = await this.loadManageable(actor, userId);
    if (target.id === actor.userId) throw new ForbiddenException('Use POST /auth/password to change your own password');
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: true, sessionVersion: { increment: 1 } } });
      await this.tokens.revokeAllForUser(userId, undefined, tx);
      await this.audit.record({ action: 'STAFF_PASSWORD_RESET', entity: 'user', entityId: userId, branchId: auditBranchId(target.staffAssignments) }, tx);
    });
    return { ok: true };
  }

  async setStatus(actor: StaffContext, userId: string, status: 'ACTIVE' | 'DISABLED'): Promise<StaffResponse> {
    const target = await this.loadManageable(actor, userId);
    if (target.id === actor.userId) throw new ForbiddenException('You cannot disable yourself');
    if (status === 'DISABLED') await this.ensureOwnerRemains(userId, false);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id: userId }, data: { status, sessionVersion: { increment: 1 } }, select: STAFF_SELECT });
      await this.tokens.revokeAllForUser(userId, undefined, tx);
      await this.audit.record({ action: status === 'DISABLED' ? 'STAFF_DISABLED' : 'STAFF_ENABLED', entity: 'user', entityId: userId, branchId: auditBranchId(target.staffAssignments), data: { before: target.status, after: updated.status } }, tx);
      return updated;
    });
  }

  // A manager may only manage staff whose every assignment is inside the manager's
  // branches and is not an owner-only role. Anyone else is reported as not found.
  private async loadManageable(actor: StaffContext, userId: string) {
    const target = await this.prisma.user.findUnique({ where: { id: userId }, select: STAFF_SELECT });
    if (!target || target.staffAssignments.length === 0) throw new NotFoundException();
    if (actor.roles.includes('OWNER')) return target;
    const manageable = target.staffAssignments.every(
      (a) => a.branchId !== null && canAccessBranch(actor, a.branchId) && !OWNER_ONLY_ROLES.includes(a.role),
    );
    if (!manageable) throw new NotFoundException();
    return target;
  }

  private async checkGrantable(actor: StaffContext, requested: AssignmentDto[]): Promise<{ role: StaffRole; branchId: string | null }[]> {
    const isOwner = actor.roles.includes('OWNER');
    const result: { role: StaffRole; branchId: string | null }[] = [];
    const seen = new Set<string>();
    for (const a of requested) {
      const branchId = a.role === 'OWNER' ? null : (a.branchId ?? null);
      if (!isOwner && (OWNER_ONLY_ROLES.includes(a.role) || branchId === null)) {
        throw new ForbiddenException(`Only the owner can grant ${a.role}${branchId === null ? ' for all branches' : ''}`);
      }
      if (branchId !== null && !canAccessBranch(actor, branchId)) throw new ForbiddenException('Branch is outside your scope');
      const key = `${a.role}:${branchId}`;
      if (!seen.has(key)) {
        seen.add(key);
        result.push({ role: a.role, branchId });
      }
    }
    const branchIds = result.map((a) => a.branchId).filter((id): id is string => id !== null);
    if (branchIds.length > 0) {
      const found = await this.prisma.branch.count({ where: { id: { in: [...new Set(branchIds)] }, isActive: true } });
      if (found !== new Set(branchIds).size) throw new BadRequestException('Unknown or inactive branch in assignments');
    }
    return result;
  }

  private async ensureOwnerRemains(userId: string, userStaysOwner: boolean): Promise<void> {
    if (userStaysOwner) return;
    const otherOwners = await this.prisma.staffAssignment.count({
      where: { role: 'OWNER', userId: { not: userId }, user: { status: 'ACTIVE' } },
    });
    const isOwner = await this.prisma.staffAssignment.count({ where: { role: 'OWNER', userId } });
    if (isOwner > 0 && otherOwners === 0) throw new ConflictException('The last active owner cannot be removed or disabled');
  }
}
