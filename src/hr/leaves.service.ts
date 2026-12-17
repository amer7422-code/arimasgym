import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { LeaveRequestStatus, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, daysBetween, fromDbDate, isDateString, todayIn, toDbDate } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateLeaveRequestDto, CreateLeaveTypeDto, LeaveRequestsQueryDto, SetLeaveAllowanceDto, UpdateLeaveTypeDto } from './leaves.dto';
import { employeesAt, inBranchScope, type PlanEmployee } from './shifts.service';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

// A request reaches back at most this far, for leave that is recorded after it was taken (a sick day, for example).
export const LEAVE_REACH_BACK_DAYS = 62;
// And forward at most this far.
export const LEAVE_REACH_AHEAD_DAYS = 366;

export interface LeaveTypeResponse {
  id: string;
  name: string;
  color: string;
  paid: boolean;
  yearlyDays: number | null;
  archived: boolean;
}

export interface LeaveRequestResponse {
  id: string;
  branchId: string;
  branchName: string;
  employeeProfileId: string;
  employeeName: string;
  // The employee's staff account, so a screen can tell the reader's own leave apart.
  employeeUserId: string | null;
  leaveTypeId: string;
  typeName: string;
  color: string;
  startsOn: string;
  endsOn: string;
  days: number;
  paid: boolean;
  reason: string;
  status: LeaveRequestStatus;
  requestedById: string;
  requestedByName: string | null;
  decidedById: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  cancelledById: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

// allowance null means no yearly limit; remaining is then null too.
export interface LeaveBalance {
  leaveTypeId: string;
  allowance: number | null;
  custom: boolean;
  used: number;
  pending: number;
  remaining: number | null;
}

export interface LeaveBalancesResponse {
  branchId: string;
  year: number;
  types: LeaveTypeResponse[];
  rows: { employee: PlanEmployee; balances: LeaveBalance[] }[];
}

export interface MyLeavesResponse {
  employeeProfileId: string;
  fullName: string;
  year: number;
  types: LeaveTypeResponse[];
  balances: LeaveBalance[];
  requests: LeaveRequestResponse[];
  // Where the caller works now, for the branch of a new request.
  branches: { id: string; name: string }[];
}

export interface LeaveAllowanceResponse {
  employeeProfileId: string;
  leaveTypeId: string;
  year: number;
  days: number | null;
  defaultDays: number | null;
}

const TYPE_SELECT = { id: true, name: true, color: true, paid: true, yearlyDays: true, archivedAt: true } as const;
type TypeRow = Prisma.LeaveTypeGetPayload<{ select: typeof TYPE_SELECT }>;

const REQUEST_SELECT = {
  id: true, branchId: true, employeeProfileId: true, leaveTypeId: true, startsOn: true, endsOn: true, days: true, paid: true, reason: true,
  status: true, requestedById: true, decidedById: true, decidedAt: true, decisionNote: true, cancelledById: true, cancelledAt: true, createdAt: true,
  branch: { select: { name: true } }, employeeProfile: { select: { fullName: true, userId: true } }, leaveType: { select: { name: true, color: true } },
} as const;
type RequestRow = Prisma.LeaveRequestGetPayload<{ select: typeof REQUEST_SELECT }>;

function toType(row: TypeRow): LeaveTypeResponse {
  return { id: row.id, name: row.name, color: row.color, paid: row.paid, yearlyDays: row.yearlyDays, archived: row.archivedAt !== null };
}

function yearRange(year: number): { from: Date; to: Date } {
  return { from: toDbDate(`${year}-01-01`), to: toDbDate(`${year}-12-31`) };
}

// HR-LEAVES-04: leave types, requests and yearly balances. Owner's choices (2026-12-17): whole calendar days; annual
// 21 days a year, sick and unpaid with no yearly limit; paid or unpaid is a mark only and changes no pay; approved
// leave keeps planned shifts and the day shows as leave. Nobody decides their own leave.
@Injectable()
export class LeavesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async listTypes(includeArchived: boolean): Promise<LeaveTypeResponse[]> {
    const rows = await this.prisma.leaveType.findMany({
      where: includeArchived ? {} : { archivedAt: null },
      select: TYPE_SELECT,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toType);
  }

  async createType(dto: CreateLeaveTypeDto): Promise<LeaveTypeResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, dto.name, null);
      const row = await tx.leaveType.create({
        data: { name: dto.name, color: dto.color, paid: dto.paid, yearlyDays: dto.yearlyDays ?? null },
        select: TYPE_SELECT,
      });
      await this.audit.record({ action: 'HR_LEAVE_TYPE_CREATED', entity: 'leave_type', entityId: row.id, data: { name: row.name, paid: row.paid, yearlyDays: row.yearlyDays } }, tx);
      return toType(row);
    });
  }

  async updateType(id: string, dto: UpdateLeaveTypeDto, now = new Date()): Promise<LeaveTypeResponse> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.leaveType.findUnique({ where: { id }, select: TYPE_SELECT });
      if (!current) throw new NotFoundException('Leave type not found');
      if (dto.name !== undefined) await this.assertNameFree(tx, dto.name, id);
      const row = await tx.leaveType.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.color !== undefined ? { color: dto.color } : {}),
          ...(dto.paid !== undefined ? { paid: dto.paid } : {}),
          ...(dto.yearlyDays !== undefined ? { yearlyDays: dto.yearlyDays } : {}),
          ...(dto.archived !== undefined ? { archivedAt: dto.archived ? current.archivedAt ?? now : null } : {}),
        },
        select: TYPE_SELECT,
      });
      await this.audit.record({
        action: 'HR_LEAVE_TYPE_UPDATED', entity: 'leave_type', entityId: id,
        data: { name: row.name, paid: row.paid, yearlyDays: row.yearlyDays, archived: row.archivedAt !== null },
      }, tx);
      return toType(row);
    });
  }

  async list(actor: StaffContext, q: LeaveRequestsQueryDto): Promise<LeaveRequestResponse[]> {
    if (!inBranchScope(actor, q.branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    if (q.from && q.to && q.to < q.from) throw new BadRequestException('to must not be before from');
    const rows = await this.prisma.leaveRequest.findMany({
      where: {
        branchId: q.branchId,
        ...(q.status ? { status: q.status } : {}),
        ...(q.employeeProfileId ? { employeeProfileId: q.employeeProfileId } : {}),
        ...(q.to ? { startsOn: { lte: toDbDate(q.to) } } : {}),
        ...(q.from ? { endsOn: { gte: toDbDate(q.from) } } : {}),
      },
      select: REQUEST_SELECT,
      orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });
    return this.responses(this.prisma, rows);
  }

  async balances(actor: StaffContext, branchId: string, year: number): Promise<LeaveBalancesResponse> {
    if (!inBranchScope(actor, branchId)) throw new ForbiddenException('Branch is outside your assigned scope');
    const employees = await employeesAt(this.prisma, branchId, `${year}-01-01`, `${year}-12-31`);
    const types = await this.prisma.leaveType.findMany({ where: { archivedAt: null }, select: TYPE_SELECT, orderBy: { createdAt: 'asc' } });
    const ids = employees.map((e) => e.employeeProfileId);
    const computed = await this.computeBalances(this.prisma, ids, types, year);
    return {
      branchId, year, types: types.map(toType),
      rows: employees.map((employee) => ({ employee, balances: computed.get(employee.employeeProfileId) ?? [] })),
    };
  }

  async mine(actor: StaffContext, year: number, now = new Date()): Promise<MyLeavesResponse> {
    const profile = await this.ownProfile(actor);
    const types = await this.prisma.leaveType.findMany({ where: { archivedAt: null }, select: TYPE_SELECT, orderBy: { createdAt: 'asc' } });
    const range = yearRange(year);
    const [computed, rows, placements] = await Promise.all([
      this.computeBalances(this.prisma, [profile.id], types, year),
      this.prisma.leaveRequest.findMany({
        where: { employeeProfileId: profile.id, startsOn: { lte: range.to }, endsOn: { gte: range.from } },
        select: REQUEST_SELECT,
        orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.employmentPlacement.findMany({
        where: { employeeProfileId: profile.id, startsOn: { lte: toDbDate(todayIn('UTC', now)) }, OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(todayIn('UTC', now)) } }] },
        select: { branch: { select: { id: true, name: true, isActive: true } } },
        orderBy: [{ isPrimary: 'desc' }, { startsOn: 'asc' }],
      }),
    ]);
    const branches = new Map<string, { id: string; name: string }>();
    for (const p of placements) if (p.branch.isActive) branches.set(p.branch.id, { id: p.branch.id, name: p.branch.name });
    return {
      employeeProfileId: profile.id, fullName: profile.fullName, year, types: types.map(toType),
      balances: computed.get(profile.id) ?? [], requests: await this.responses(this.prisma, rows), branches: [...branches.values()],
    };
  }

  // HR-SCREENS-06: the leave tab of an employee file. Requests only from the branches the reader may see.
  async fileFor(profileId: string, year: number, branchIds: readonly string[] | 'all'): Promise<{ year: number; types: LeaveTypeResponse[]; balances: LeaveBalance[]; requests: LeaveRequestResponse[] }> {
    const types = await this.prisma.leaveType.findMany({ where: { archivedAt: null }, select: TYPE_SELECT, orderBy: { createdAt: 'asc' } });
    const range = yearRange(year);
    const [computed, rows] = await Promise.all([
      this.computeBalances(this.prisma, [profileId], types, year),
      this.prisma.leaveRequest.findMany({
        where: { employeeProfileId: profileId, ...(branchIds === 'all' ? {} : { branchId: { in: [...branchIds] } }), startsOn: { lte: range.to }, endsOn: { gte: range.from } },
        select: REQUEST_SELECT,
        orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);
    return { year, types: types.map(toType), balances: computed.get(profileId) ?? [], requests: await this.responses(this.prisma, rows) };
  }

  // The caller's own request waits for a decision. For someone else's, the caller needs hr.leaves.approve at the
  // branch, and the request is approved at once by the caller.
  async create(actor: StaffContext, dto: CreateLeaveRequestDto, now = new Date()): Promise<LeaveRequestResponse> {
    if (!isDateString(dto.startsOn) || !isDateString(dto.endsOn)) throw new BadRequestException('startsOn and endsOn must be calendar dates');
    if (dto.endsOn < dto.startsOn) throw new BadRequestException('endsOn must not be before startsOn');
    if (dto.startsOn.slice(0, 4) !== dto.endsOn.slice(0, 4)) throw new BadRequestException('A leave request stays inside one calendar year; split it at the new year');
    const days = daysBetween(dto.startsOn, dto.endsOn) + 1;
    return this.prisma.$transaction(async (tx) => {
      const branch = await this.branch(tx, dto.branchId);
      const today = todayIn(branch.timezone, now);
      if (dto.startsOn < addDays(today, -LEAVE_REACH_BACK_DAYS)) throw new BadRequestException(`A leave request reaches back at most ${LEAVE_REACH_BACK_DAYS} days`);
      if (dto.endsOn > addDays(today, LEAVE_REACH_AHEAD_DAYS)) throw new BadRequestException(`A leave request reaches ahead at most ${LEAVE_REACH_AHEAD_DAYS} days`);

      const profileId = dto.employeeProfileId ?? (await this.ownProfile(actor)).id;
      const profile = await this.lockProfile(tx, profileId);
      const own = profile.userId === actor.userId;
      if (!own) {
        if (!hasPermission(actor, 'hr.leaves.approve', dto.branchId)) throw new ForbiddenException('Adding leave for someone else needs hr.leaves.approve at this branch');
      } else if (actor.roles.length === 1 && actor.roles[0] === 'KIOSK') {
        throw new ForbiddenException('The kiosk has no leave of its own');
      }
      await this.assertWorksAt(tx, profile.id, dto.branchId, dto.startsOn);
      const type = await tx.leaveType.findUnique({ where: { id: dto.leaveTypeId }, select: TYPE_SELECT });
      if (!type || type.archivedAt) throw new BadRequestException('Unknown or archived leave type');
      await this.assertNoOverlap(tx, profile.id, dto.startsOn, dto.endsOn, null);
      await this.assertBalance(tx, profile.id, type, Number(dto.startsOn.slice(0, 4)), days, true, null);

      const created = await tx.leaveRequest.create({
        data: {
          employeeProfileId: profile.id, branchId: dto.branchId, leaveTypeId: type.id, startsOn: toDbDate(dto.startsOn), endsOn: toDbDate(dto.endsOn),
          days, paid: type.paid, reason: dto.reason, requestedById: actor.userId,
          ...(own ? {} : { status: 'APPROVED' as const, decidedById: actor.userId, decidedAt: now }),
        },
        select: { id: true },
      });
      await this.audit.record({
        action: 'HR_LEAVE_REQUESTED', entity: 'leave_request', entityId: created.id, branchId: dto.branchId,
        data: { employeeProfileId: profile.id, leaveTypeId: type.id, days, own },
      }, tx);
      if (!own) {
        await this.audit.record({ action: 'HR_LEAVE_APPROVED', entity: 'leave_request', entityId: created.id, branchId: dto.branchId, data: { employeeProfileId: profile.id, days } }, tx);
      }
      return this.response(tx, created.id);
    });
  }

  async decide(actor: StaffContext, id: string, decision: 'APPROVED' | 'REJECTED', note: string | null, now = new Date()): Promise<LeaveRequestResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockRequest(tx, id);
      if (!inBranchScope(actor, row.branchId)) throw new NotFoundException('Leave request not found');
      if (row.status !== 'PENDING') throw new BadRequestException('This leave request was already decided or cancelled');
      const profile = await this.lockProfile(tx, row.employeeProfileId);
      if (profile.userId === actor.userId) throw new ForbiddenException('Nobody decides their own leave');
      if (decision === 'APPROVED') {
        const type = await tx.leaveType.findUniqueOrThrow({ where: { id: row.leaveTypeId }, select: TYPE_SELECT });
        await this.assertBalance(tx, row.employeeProfileId, type, Number(fromDbDate(row.startsOn).slice(0, 4)), row.days, false, row.id);
      }
      await tx.leaveRequest.update({
        where: { id },
        data: { status: decision, decidedById: actor.userId, decidedAt: now, decisionNote: note && note.length > 0 ? note : null },
      });
      await this.audit.record({
        action: decision === 'APPROVED' ? 'HR_LEAVE_APPROVED' : 'HR_LEAVE_REJECTED', entity: 'leave_request', entityId: id, branchId: row.branchId,
        data: { employeeProfileId: row.employeeProfileId, days: row.days },
      }, tx);
      return this.response(tx, id);
    });
  }

  // The employee may withdraw their own request while it waits. Cancelling an approved leave, or someone else's
  // request, needs hr.leaves.approve at the branch, and never for one's own leave.
  async cancel(actor: StaffContext, id: string, now = new Date()): Promise<LeaveRequestResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockRequest(tx, id);
      const profile = await this.lockProfile(tx, row.employeeProfileId);
      const own = profile.userId === actor.userId;
      if (!own && !inBranchScope(actor, row.branchId)) throw new NotFoundException('Leave request not found');
      if (row.status !== 'PENDING' && row.status !== 'APPROVED') throw new BadRequestException('Only a waiting or approved leave can be cancelled');
      const allowed = own ? row.status === 'PENDING' : hasPermission(actor, 'hr.leaves.approve', row.branchId);
      if (!allowed) {
        throw new ForbiddenException(own ? 'An approved leave of your own is cancelled by your manager' : 'Cancelling someone else\'s leave needs hr.leaves.approve at this branch');
      }
      await tx.leaveRequest.update({ where: { id }, data: { status: 'CANCELLED', cancelledById: actor.userId, cancelledAt: now } });
      await this.audit.record({
        action: 'HR_LEAVE_CANCELLED', entity: 'leave_request', entityId: id, branchId: row.branchId,
        data: { employeeProfileId: row.employeeProfileId, days: row.days, wasApproved: row.status === 'APPROVED', own },
      }, tx);
      return this.response(tx, id);
    });
  }

  async setAllowance(actor: StaffContext, dto: SetLeaveAllowanceDto): Promise<LeaveAllowanceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.employeeProfile.findUnique({ where: { id: dto.employeeProfileId }, select: { id: true } });
      if (!profile) throw new NotFoundException('Employee not found');
      const type = await tx.leaveType.findUnique({ where: { id: dto.leaveTypeId }, select: TYPE_SELECT });
      if (!type) throw new NotFoundException('Leave type not found');
      const key = { employeeProfileId: dto.employeeProfileId, leaveTypeId: dto.leaveTypeId, year: dto.year };
      if (dto.days === null) {
        await tx.leaveAllowance.deleteMany({ where: key });
      } else {
        await tx.leaveAllowance.upsert({
          where: { employeeProfileId_leaveTypeId_year: key },
          create: { ...key, days: dto.days, updatedById: actor.userId },
          update: { days: dto.days, updatedById: actor.userId },
        });
      }
      await this.audit.record({ action: 'HR_LEAVE_ALLOWANCE_SET', entity: 'employee_profile', entityId: dto.employeeProfileId, data: { ...key, days: dto.days } }, tx);
      return { ...key, days: dto.days, defaultDays: type.yearlyDays };
    });
  }

  // Per employee and type: the allowance (their own number of days, else the type's default), the approved days and
  // the days still waiting for a decision, all in the given calendar year at every branch.
  private async computeBalances(db: Db, employeeProfileIds: string[], types: TypeRow[], year: number): Promise<Map<string, LeaveBalance[]>> {
    const result = new Map<string, LeaveBalance[]>();
    if (employeeProfileIds.length === 0) return result;
    const range = yearRange(year);
    const [allowances, sums] = await Promise.all([
      db.leaveAllowance.findMany({ where: { employeeProfileId: { in: employeeProfileIds }, year }, select: { employeeProfileId: true, leaveTypeId: true, days: true } }),
      db.leaveRequest.groupBy({
        by: ['employeeProfileId', 'leaveTypeId', 'status'],
        where: { employeeProfileId: { in: employeeProfileIds }, status: { in: ['APPROVED', 'PENDING'] }, startsOn: { gte: range.from, lte: range.to } },
        _sum: { days: true },
      }),
    ]);
    for (const employeeProfileId of employeeProfileIds) {
      result.set(employeeProfileId, types.map((type) => {
        const own = allowances.find((a) => a.employeeProfileId === employeeProfileId && a.leaveTypeId === type.id);
        const sum = (status: LeaveRequestStatus) =>
          sums.find((s) => s.employeeProfileId === employeeProfileId && s.leaveTypeId === type.id && s.status === status)?._sum.days ?? 0;
        const allowance = own ? own.days : type.yearlyDays;
        const used = sum('APPROVED');
        const pending = sum('PENDING');
        return { leaveTypeId: type.id, allowance, custom: Boolean(own), used, pending, remaining: allowance === null ? null : allowance - used - pending };
      }));
    }
    return result;
  }

  // withPending: a new request counts the days still waiting too. On approval only the approved days count, so a
  // lowered allowance cannot be passed by approving.
  private async assertBalance(tx: Tx, employeeProfileId: string, type: TypeRow, year: number, days: number, withPending: boolean, exceptId: string | null): Promise<void> {
    const own = await tx.leaveAllowance.findUnique({
      where: { employeeProfileId_leaveTypeId_year: { employeeProfileId, leaveTypeId: type.id, year } },
      select: { days: true },
    });
    const allowance = own ? own.days : type.yearlyDays;
    if (allowance === null) return;
    const range = yearRange(year);
    const taken = await tx.leaveRequest.aggregate({
      where: {
        employeeProfileId, leaveTypeId: type.id, startsOn: { gte: range.from, lte: range.to },
        status: { in: withPending ? ['APPROVED', 'PENDING'] : ['APPROVED'] },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      _sum: { days: true },
    });
    const remaining = allowance - (taken._sum.days ?? 0);
    if (days > remaining) {
      // The error envelope keeps only the message, so the numbers are in it.
      throw new BadRequestException(`Not enough ${type.name} leave left: ${Math.max(0, remaining)} of ${allowance} days`);
    }
  }

  private async assertNoOverlap(tx: Tx, employeeProfileId: string, startsOn: string, endsOn: string, exceptId: string | null): Promise<void> {
    const clash = await tx.leaveRequest.findFirst({
      where: {
        employeeProfileId, status: { in: ['PENDING', 'APPROVED'] }, startsOn: { lte: toDbDate(endsOn) }, endsOn: { gte: toDbDate(startsOn) },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true, startsOn: true, endsOn: true, status: true },
    });
    if (clash) {
      throw new ConflictException(`These days overlap another ${clash.status === 'APPROVED' ? 'approved' : 'waiting'} leave of the same employee, ${fromDbDate(clash.startsOn)} to ${fromDbDate(clash.endsOn)}`);
    }
  }

  private async assertNameFree(tx: Tx, name: string, exceptId: string | null): Promise<void> {
    const clash = await tx.leaveType.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
    if (clash) throw new ConflictException('A leave type with this name already exists');
  }

  private async lockRequest(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "leave_requests" WHERE id = ${id}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Leave request not found');
    return tx.leaveRequest.findUniqueOrThrow({
      where: { id },
      select: { id: true, branchId: true, employeeProfileId: true, leaveTypeId: true, startsOn: true, days: true, status: true },
    });
  }

  private async lockProfile(tx: Tx, id: string): Promise<{ id: string; fullName: string; userId: string | null }> {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "employee_profiles" WHERE id = ${id}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Employee not found');
    return tx.employeeProfile.findUniqueOrThrow({ where: { id }, select: { id: true, fullName: true, userId: true } });
  }

  private async assertWorksAt(db: Tx, employeeProfileId: string, branchId: string, date: string): Promise<void> {
    const placement = await db.employmentPlacement.findFirst({
      where: { employeeProfileId, branchId, startsOn: { lte: toDbDate(date) }, OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(date) } }] },
      select: { id: true },
    });
    if (!placement) throw new BadRequestException('This employee does not work at this branch on the first day of the leave');
  }

  private async ownProfile(actor: StaffContext): Promise<{ id: string; fullName: string }> {
    if (actor.roles.length === 1 && actor.roles[0] === 'KIOSK') throw new ForbiddenException('The kiosk has no leave of its own');
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId: actor.userId }, select: { id: true, fullName: true } });
    if (!profile) throw new NotFoundException('Your account has no employee file yet; ask your manager to add one');
    return profile;
  }

  private async branch(db: Db, branchId: string): Promise<{ id: string; timezone: string }> {
    const branch = await db.branch.findFirst({ where: { id: branchId, isActive: true }, select: { id: true, timezone: true } });
    if (!branch) throw new BadRequestException('Unknown or inactive branch');
    return branch;
  }

  private async response(db: Db, id: string): Promise<LeaveRequestResponse> {
    const row = await db.leaveRequest.findUniqueOrThrow({ where: { id }, select: REQUEST_SELECT });
    const [out] = await this.responses(db, [row]);
    return out as LeaveRequestResponse;
  }

  private async responses(db: Db, rows: RequestRow[]): Promise<LeaveRequestResponse[]> {
    const userIds = [...new Set(rows.flatMap((r) => [r.requestedById, r.decidedById, r.cancelledById]).filter((v): v is string => Boolean(v)))];
    const people = userIds.length > 0 ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true, phone: true } }) : [];
    const name = (userId: string | null) => {
      const u = people.find((p) => p.id === userId);
      return u ? u.fullName ?? u.phone : null;
    };
    return rows.map((r) => ({
      id: r.id, branchId: r.branchId, branchName: r.branch.name, employeeProfileId: r.employeeProfileId, employeeName: r.employeeProfile.fullName,
      employeeUserId: r.employeeProfile.userId,
      leaveTypeId: r.leaveTypeId, typeName: r.leaveType.name, color: r.leaveType.color, startsOn: fromDbDate(r.startsOn), endsOn: fromDbDate(r.endsOn),
      days: r.days, paid: r.paid, reason: r.reason, status: r.status, requestedById: r.requestedById, requestedByName: name(r.requestedById),
      decidedById: r.decidedById, decidedByName: name(r.decidedById), decidedAt: r.decidedAt?.toISOString() ?? null, decisionNote: r.decisionNote,
      cancelledById: r.cancelledById, cancelledByName: name(r.cancelledById), cancelledAt: r.cancelledAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString(),
    }));
  }
}
