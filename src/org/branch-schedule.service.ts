import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, isDateString, toDbDate, todayIn } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';
import { OperatingCalendarRevisionService } from '../finance/operating-calendar-revision.service';
import { branchOpenAt, formatTime, localClock, parseTime, validateWeek, type OpenState, type OpeningInterval } from './branch-schedule';
import type { CreateBranchClosureDto, SetBranchHoursDto } from './org.dto';
import type { BranchClosureResponse, BranchScheduleResponse } from './org.response';

type Db = Pick<Prisma.TransactionClient, 'branchOpeningHours' | 'branchClosure'>;

// F-52: branch weekly hours and closures. Owns the branch_opening_hours and branch_closures tables;
// attendance asks this service whether a branch is open.
@Injectable()
export class BranchScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly calendarHistory: OperatingCalendarRevisionService,
  ) {}

  async openState(branch: { id: string; timezone: string }, now: Date, db: Db = this.prisma): Promise<OpenState> {
    const clock = localClock(branch.timezone, now);
    const [hours, closures] = await Promise.all([
      db.branchOpeningHours.findMany({ where: { branchId: branch.id }, select: { weekday: true, openMinute: true, closeMinute: true } }),
      db.branchClosure.findMany({
        where: { branchId: branch.id, startsOn: { lte: toDbDate(clock.date) }, endsOn: { gte: toDbDate(clock.date) } },
        select: { startsOn: true, endsOn: true },
      }),
    ]);
    return branchOpenAt(clock, hours, closures.map((c) => ({ startsOn: fromDbDate(c.startsOn), endsOn: fromDbDate(c.endsOn) })));
  }

  // Readable by any staff member with the branch in scope (reception needs to know the hours).
  async get(staff: StaffContext, branchId: string): Promise<BranchScheduleResponse> {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, timezone: true } });
    if (!branch) throw new NotFoundException();
    const today = todayIn(branch.timezone);
    const [hours, closures, state] = await Promise.all([
      this.prisma.branchOpeningHours.findMany({ where: { branchId }, orderBy: [{ weekday: 'asc' }, { openMinute: 'asc' }] }),
      this.prisma.branchClosure.findMany({ where: { branchId, endsOn: { gte: toDbDate(today) } }, orderBy: { startsOn: 'asc' } }),
      this.openState(branch, new Date()),
    ]);
    return {
      branchId,
      timezone: branch.timezone,
      openNow: state.open,
      weeklyHours: hours.map((h) => ({ weekday: h.weekday, opens: formatTime(h.openMinute), closes: formatTime(h.closeMinute) })),
      closures: closures.map(toClosureResponse),
    };
  }

  // Replaces the whole week. An empty list means "always open".
  async setHours(staff: StaffContext, branchId: string, dto: SetBranchHoursDto): Promise<BranchScheduleResponse> {
    assertBranch(staff, branchId);
    const intervals: OpeningInterval[] = dto.intervals.map((i) => {
      const openMinute = parseTime(i.opens, false);
      const closeMinute = parseTime(i.closes, true);
      if (openMinute === null || closeMinute === null) throw new BadRequestException('Times must be HH:MM (24:00 only as a closing time)');
      return { weekday: i.weekday, openMinute, closeMinute };
    });
    const problem = validateWeek(intervals);
    if (problem) throw new BadRequestException(problem);

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true } });
      if (!branch) throw new NotFoundException();
      const periodSettings = await tx.financialPeriodSettings.findUnique({ where: { branchId }, select: { mode: true } });
      if (periodSettings?.mode === 'AUTO_DAILY' && intervals.length === 0) {
        throw new BadRequestException('AUTO_DAILY requires explicit branch opening hours; use DISABLED or MANUAL before clearing the schedule');
      }
      const before = await tx.branchOpeningHours.findMany({ where: { branchId }, select: { weekday: true, openMinute: true, closeMinute: true } });
      await tx.branchOpeningHours.deleteMany({ where: { branchId } });
      if (intervals.length) await tx.branchOpeningHours.createMany({ data: intervals.map((i) => ({ ...i, branchId })) });
      await this.calendarHistory.appendCurrentSnapshot(tx, branchId, addDays(todayIn((await tx.branch.findUniqueOrThrow({ where: { id: branchId }, select: { timezone: true } })).timezone), 1), staff.userId, 'BRANCH_HOURS_UPDATED', 'Weekly branch opening hours updated.');
      await this.audit.record({ action: 'BRANCH_HOURS_UPDATED', entity: 'branch', entityId: branchId, branchId, data: { before: before.map((i) => ({ ...i })), after: intervals.map((i) => ({ ...i })) } }, tx);
      await this.outbox.append(tx, {
        eventType: 'organization.branch.hours_updated', aggregateType: 'branch', aggregateId: branchId,
        branchId, payload: {
          branchId,
          intervals: [...intervals].sort((a, b) => a.weekday - b.weekday || a.openMinute - b.openMinute)
            .map((interval) => ({ weekday: interval.weekday, opensAtMinute: interval.openMinute, closesAtMinute: interval.closeMinute })),
        },
      });
    });
    return this.get(staff, branchId);
  }

  async addClosure(staff: StaffContext, branchId: string, dto: CreateBranchClosureDto): Promise<BranchClosureResponse> {
    assertBranch(staff, branchId);
    if (!isDateString(dto.startsOn) || !isDateString(dto.endsOn)) throw new BadRequestException('Dates must be YYYY-MM-DD');
    if (dto.endsOn < dto.startsOn) throw new BadRequestException('endsOn must not be before startsOn');
    if (dto.endsOn > addDays(dto.startsOn, 365)) throw new BadRequestException('A closure may last at most one year');
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException('reason is required');
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true } });
      if (!branch) throw new NotFoundException();
      const closure = await tx.branchClosure.create({
        data: { branchId, startsOn: toDbDate(dto.startsOn), endsOn: toDbDate(dto.endsOn), reason, createdById: staff.userId },
      });
      const branchTimezone = (await tx.branch.findUniqueOrThrow({ where: { id: branchId }, select: { timezone: true } })).timezone;
      await this.calendarHistory.appendCurrentSnapshot(tx, branchId, addDays(todayIn(branchTimezone), 1), staff.userId, 'BRANCH_CLOSURE_CREATED', reason);
      const view = toClosureResponse(closure);
      await this.audit.record({ action: 'BRANCH_CLOSURE_CREATED', entity: 'branch_closure', entityId: closure.id, branchId, data: { ...view } }, tx);
      await this.outbox.append(tx, {
        eventType: 'organization.branch.closure_created', aggregateType: 'branch', aggregateId: branchId,
        branchId, payload: { branchId, closureId: closure.id, startsOn: view.startsOn, endsOn: view.endsOn },
      });
      return view;
    });
  }

  async removeClosure(staff: StaffContext, branchId: string, closureId: string): Promise<void> {
    assertBranch(staff, branchId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      const closure = await tx.branchClosure.findFirst({ where: { id: closureId, branchId } });
      if (!closure) throw new NotFoundException();
      await tx.branchClosure.delete({ where: { id: closureId } });
      const branchTimezone = (await tx.branch.findUniqueOrThrow({ where: { id: branchId }, select: { timezone: true } })).timezone;
      await this.calendarHistory.appendCurrentSnapshot(tx, branchId, addDays(todayIn(branchTimezone), 1), staff.userId, 'BRANCH_CLOSURE_DELETED', 'Branch closure removed: ' + closure.reason);
      await this.audit.record({ action: 'BRANCH_CLOSURE_DELETED', entity: 'branch_closure', entityId: closureId, branchId, data: { ...toClosureResponse(closure) } }, tx);
      const view = toClosureResponse(closure);
      await this.outbox.append(tx, {
        eventType: 'organization.branch.closure_deleted', aggregateType: 'branch', aggregateId: branchId,
        branchId, payload: { branchId, closureId, startsOn: view.startsOn, endsOn: view.endsOn },
      });
    });
  }
}

function toClosureResponse(c: { id: string; startsOn: Date; endsOn: Date; reason: string }): BranchClosureResponse {
  return { id: c.id, startsOn: fromDbDate(c.startsOn), endsOn: fromDbDate(c.endsOn), reason: c.reason };
}
