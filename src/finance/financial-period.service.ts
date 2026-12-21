import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { toDbDate } from '../common/dates';
import { localClock } from '../org/branch-schedule';
import { OperatingCalendarRevisionService } from './operating-calendar-revision.service';
import type { FinancialPeriodResponse, FinancialPeriodSettingsResponse } from './financial-period.response';
import type { CreateFinancialPeriodDto, PeriodReasonDto, UpdateFinancialPeriodSettingsDto } from './financial-period.dto';

@Injectable()
export class FinancialPeriodService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly calendarHistory: OperatingCalendarRevisionService) {}
  async list(staff: StaffContext, branchId?: string): Promise<FinancialPeriodResponse[]> {
    if (branchId) assertBranch(staff, branchId);
    const where: Prisma.FinancialPeriodWhereInput = { ...(branchId ? { branchId } : staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } }) };
    return this.prisma.financialPeriod.findMany({ where, orderBy: [{ branchId: 'asc' }, { startsOn: 'desc' }] });
  }
  async create(staff: StaffContext, dto: CreateFinancialPeriodDto): Promise<FinancialPeriodResponse> {
    assertBranch(staff, dto.branchId);
    const startsOn = this.date(dto.startsOn), endsOn = this.date(dto.endsOn);
    if (endsOn < startsOn) throw new BadRequestException('endsOn must be on or after startsOn');
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${dto.branchId}, 71031))`;
        const branch = await tx.branch.findUnique({ where: { id: dto.branchId }, select: { id: true, isActive: true } });
        if (!branch?.isActive) throw new NotFoundException('Branch not found');
        const settings = await tx.financialPeriodSettings.findUnique({ where: { branchId: dto.branchId }, select: { mode: true } });
        if (settings && settings.mode !== 'MANUAL') {
          throw new ConflictException('Manual financial periods can only be created when the branch is in MANUAL mode');
        }
        const finalizedMonth = await tx.financialMonthEndFinalization.findFirst({
          where: { branchId: dto.branchId, startsOn: { lte: endsOn }, endsOn: { gte: startsOn } },
          select: { id: true, year: true, month: true },
        });
        if (finalizedMonth) {
          throw new ConflictException('A financial period intersecting a finalized month cannot be created');
        }
        const created = await tx.financialPeriod.create({ data: { branchId: dto.branchId, name: dto.name.trim(), startsOn, endsOn, createdById: staff.userId } });
        await this.audit.record({ action: 'FINANCIAL_PERIOD_CREATED', entity: 'financial_period', entityId: created.id, branchId: created.branchId, data: { name: created.name, startsOn: dto.startsOn, endsOn: dto.endsOn } }, tx);
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2004'].includes(error.code)) throw new ConflictException('A financial period already overlaps these dates in this branch');
      if (error instanceof Error && /financial periods cannot overlap/.test(error.message)) throw new ConflictException('A financial period already overlaps these dates in this branch');
      throw error;
    }
  }
  async review(staff: StaffContext, id: string, dto: PeriodReasonDto): Promise<FinancialPeriodResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended((SELECT branch_id::text FROM financial_periods WHERE id = ${id}::uuid), 71031))`;
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM financial_periods WHERE id = ${id}::uuid FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Financial period not found');
      const period = await tx.financialPeriod.findUniqueOrThrow({ where: { id } });
      if (!canAccessBranch(staff, period.branchId)) throw new NotFoundException('Financial period not found');
      if (period.status !== 'OPEN') throw new ConflictException('Only an open financial period can be submitted for review');
      const updated = await tx.financialPeriod.update({ where: { id }, data: { status: 'REVIEW' } });
      await this.audit.record({ action: 'FINANCIAL_PERIOD_SUBMITTED_FOR_REVIEW', entity: 'financial_period', entityId: id, branchId: period.branchId, data: { reason: dto.reason.trim() } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
  async close(staff: StaffContext, id: string, dto: PeriodReasonDto): Promise<FinancialPeriodResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended((SELECT branch_id::text FROM financial_periods WHERE id = ${id}::uuid), 71031))`;
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM financial_periods WHERE id = ${id}::uuid FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Financial period not found');
      const period = await tx.financialPeriod.findUniqueOrThrow({ where: { id } });
      if (!canAccessBranch(staff, period.branchId)) throw new NotFoundException('Financial period not found');
      if (period.status === 'CLOSED') throw new ConflictException('Financial period is already closed');
      const updated = await tx.financialPeriod.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date(), closedById: staff.userId, closeReason: dto.reason.trim(), reopenedAt: null, reopenedById: null, reopenReason: null } });
      await this.audit.record({ action: 'FINANCIAL_PERIOD_CLOSED', entity: 'financial_period', entityId: id, branchId: period.branchId, data: { reason: dto.reason.trim(), startsOn: period.startsOn.toISOString(), endsOn: period.endsOn.toISOString() } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
  async reopen(staff: StaffContext, id: string, dto: PeriodReasonDto): Promise<FinancialPeriodResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended((SELECT branch_id::text FROM financial_periods WHERE id = ${id}::uuid), 71031))`;
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM financial_periods WHERE id = ${id}::uuid FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Financial period not found');
      const period = await tx.financialPeriod.findUniqueOrThrow({ where: { id } });
      if (!canAccessBranch(staff, period.branchId)) throw new NotFoundException('Financial period not found');
      if (period.status !== 'CLOSED') throw new ConflictException('Only a closed period can be reopened');
      // A completed month-end marker is an immutable control boundary. Reopening a
      // daily period inside it would silently invalidate the month-end result.
      const finalizedMonth = await tx.financialMonthEndFinalization.findFirst({
        where: { branchId: period.branchId, startsOn: { lte: period.endsOn }, endsOn: { gte: period.startsOn } },
        select: { id: true, year: true, month: true },
      });
      if (finalizedMonth) {
        throw new ConflictException('A period intersecting a finalized month cannot be reopened; use an approved month-end reversal workflow');
      }
      const latest = await tx.financialPeriod.findFirst({ where: { branchId: period.branchId, status: 'CLOSED' }, orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }], select: { id: true } });
      if (latest?.id !== id) throw new ConflictException('Only the latest closed period in this branch may be reopened');
      const updated = await tx.financialPeriod.update({ where: { id }, data: { status: 'OPEN', reopenedAt: new Date(), reopenedById: staff.userId, reopenReason: dto.reason.trim() } });
      await this.audit.record({ action: 'FINANCIAL_PERIOD_REOPENED', entity: 'financial_period', entityId: id, branchId: period.branchId, data: { reason: dto.reason.trim() } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async getSettings(staff: StaffContext, branchId: string): Promise<FinancialPeriodSettingsResponse> {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    const settings = await this.prisma.financialPeriodSettings.findUnique({ where: { branchId } });
    return settings ?? { branchId, mode: 'MANUAL' as const, autoDailyEffectiveFrom: null, updatedById: null, createdAt: null, updatedAt: null };
  }

  async updateSettings(staff: StaffContext, branchId: string, dto: UpdateFinancialPeriodSettingsDto): Promise<FinancialPeriodSettingsResponse> {
    assertBranch(staff, branchId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true, timezone: true } });
      if (!branch) throw new NotFoundException('Branch not found');
      const before = await tx.financialPeriodSettings.findUnique({ where: { branchId } });
      const currentMode = before?.mode ?? 'MANUAL';
      const needsActivationDate = dto.mode === 'AUTO_DAILY' && (!before || currentMode !== 'AUTO_DAILY' || !before.autoDailyEffectiveFrom);
      if (currentMode !== dto.mode && dto.mode !== 'DISABLED') {
        const activePeriods = await tx.financialPeriod.count({ where: { branchId, status: { in: ['OPEN', 'REVIEW'] } } });
        if (activePeriods > 0) {
          throw new ConflictException('Close or resolve all open and review financial periods before changing between MANUAL and AUTO_DAILY modes');
        }
      }
      if (currentMode !== 'AUTO_DAILY' && dto.mode === 'AUTO_DAILY') {
        const today = toDbDate(localClock(branch.timezone).date);
        const currentOrFuturePeriods = await tx.financialPeriod.count({ where: { branchId, endsOn: { gte: today } } });
        if (currentOrFuturePeriods > 0) {
          throw new ConflictException('Resolve all current and future financial periods before enabling AUTO_DAILY');
        }
      }
      if (dto.mode === 'AUTO_DAILY') {
        const scheduledIntervals = await tx.branchOpeningHours.count({ where: { branchId } });
        if (scheduledIntervals === 0) throw new BadRequestException('AUTO_DAILY requires explicit branch opening hours; an always-open schedule has no safe closing boundary');
        if (needsActivationDate) {
          if (!dto.effectiveFrom) throw new BadRequestException('effectiveFrom (YYYY-MM-DD) is required when enabling AUTO_DAILY');
          const effectiveDate = new Date(`${dto.effectiveFrom}T00:00:00.000Z`);
          if (Number.isNaN(effectiveDate.getTime()) || effectiveDate.toISOString().slice(0, 10) !== dto.effectiveFrom) throw new BadRequestException('effectiveFrom must be a valid calendar date');
          if (dto.effectiveFrom < localClock(branch.timezone).date) throw new BadRequestException('AUTO_DAILY cannot be activated retroactively; use audited historical reconciliation for past dates');
          await this.calendarHistory.appendCurrentSnapshot(tx, branchId, dto.effectiveFrom, staff.userId, 'AUTO_DAILY_ACTIVATION', 'Initial verified operating calendar for AUTO_DAILY activation.');
        }
      }
      const updated = await tx.financialPeriodSettings.upsert({
        where: { branchId },
        create: { branchId, mode: dto.mode, updatedById: staff.userId, autoDailyEffectiveFrom: dto.mode === 'AUTO_DAILY' ? toDbDate(dto.effectiveFrom!) : null },
        update: { mode: dto.mode, updatedById: staff.userId, ...(needsActivationDate ? { autoDailyEffectiveFrom: toDbDate(dto.effectiveFrom!) } : dto.mode !== 'AUTO_DAILY' ? { autoDailyEffectiveFrom: null } : {}) },
      });
      await this.audit.record({
        action: 'FINANCIAL_PERIOD_SETTINGS_UPDATED', entity: 'financial_period_settings', entityId: branchId, branchId,
        data: { beforeMode: before?.mode ?? 'MANUAL', afterMode: updated.mode },
      }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  private date(value: string): Date {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new BadRequestException('Invalid calendar date');
    return date;
  }
}
