import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateFinancialPeriodDto, PeriodReasonDto } from './financial-period.dto';

@Injectable()
export class FinancialPeriodService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}
  async list(staff: StaffContext, branchId?: string) {
    if (branchId) assertBranch(staff, branchId);
    const where: Prisma.FinancialPeriodWhereInput = { ...(branchId ? { branchId } : staff.branchScope.kind === 'all' ? {} : { branchId: { in: staff.branchScope.branchIds } }) };
    return this.prisma.financialPeriod.findMany({ where, orderBy: [{ branchId: 'asc' }, { startsOn: 'desc' }] });
  }
  async create(staff: StaffContext, dto: CreateFinancialPeriodDto) {
    assertBranch(staff, dto.branchId);
    const startsOn = this.date(dto.startsOn), endsOn = this.date(dto.endsOn);
    if (endsOn < startsOn) throw new BadRequestException('endsOn must be on or after startsOn');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const branch = await tx.branch.findUnique({ where: { id: dto.branchId }, select: { id: true, isActive: true } });
        if (!branch?.isActive) throw new NotFoundException('Branch not found');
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
  async review(staff: StaffContext, id: string, dto: PeriodReasonDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended((SELECT branch_id::text FROM financial_periods WHERE id = ${id}::uuid), 71031))) AS "period_lock"`;
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM financial_periods WHERE id = ${id}::uuid FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Financial period not found');
      const period = await tx.financialPeriod.findUniqueOrThrow({ where: { id } });
      if (!canAccessBranch(staff, period.branchId)) throw new NotFoundException('Financial period not found');
      if (period.status !== 'OPEN') throw new ConflictException('Only an open financial period can be submitted for review');
      const updated = await tx.financialPeriod.update({ where: { id }, data: { status: 'REVIEW' } });
      await this.audit.record({ action: 'FINANCIAL_PERIOD_SUBMITTED_FOR_REVIEW', entity: 'financial_period', entityId: id, branchId: period.branchId, data: { reason: dto.reason.trim() } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
  async close(staff: StaffContext, id: string, dto: PeriodReasonDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended((SELECT branch_id::text FROM financial_periods WHERE id = ${id}::uuid), 71031))) AS "period_lock"`;
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM financial_periods WHERE id = ${id}::uuid FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Financial period not found');
      const period = await tx.financialPeriod.findUniqueOrThrow({ where: { id } });
      if (!canAccessBranch(staff, period.branchId)) throw new NotFoundException('Financial period not found');
      if (period.status === 'CLOSED') throw new ConflictException('Financial period is already closed');
      const updated = await tx.financialPeriod.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date(), closedById: staff.userId, isAutomated: false, closeReason: dto.reason.trim(), reopenedAt: null, reopenedById: null, reopenReason: null } });
      await this.audit.record({ action: 'FINANCIAL_PERIOD_CLOSED', entity: 'financial_period', entityId: id, branchId: period.branchId, data: { reason: dto.reason.trim(), startsOn: period.startsOn.toISOString(), endsOn: period.endsOn.toISOString() } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
  async reopen(staff: StaffContext, id: string, dto: PeriodReasonDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended((SELECT branch_id::text FROM financial_periods WHERE id = ${id}::uuid), 71031))) AS "period_lock"`;
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM financial_periods WHERE id = ${id}::uuid FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Financial period not found');
      const period = await tx.financialPeriod.findUniqueOrThrow({ where: { id } });
      if (!canAccessBranch(staff, period.branchId)) throw new NotFoundException('Financial period not found');
      if (period.status !== 'CLOSED') throw new ConflictException('Only a closed period can be reopened');
      const latest = await tx.financialPeriod.findFirst({ where: { branchId: period.branchId, status: 'CLOSED' }, orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }], select: { id: true } });
      if (latest?.id !== id) throw new ConflictException('Only the latest closed period in this branch may be reopened');
      const updated = await tx.financialPeriod.update({ where: { id }, data: { status: 'OPEN', reopenedAt: new Date(), reopenedById: staff.userId, reopenReason: dto.reason.trim() } });
      await this.audit.record({ action: 'FINANCIAL_PERIOD_REOPENED', entity: 'financial_period', entityId: id, branchId: period.branchId, data: { reason: dto.reason.trim() } }, tx);
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
  // ACC-02: closes whole months from the accounting section, by a person or by the app itself (closedById null). Posting an
  // entry takes the same lock in the database, so an entry is either in the month that closes, where check sees it, or refused.
  async closeRange(input: {
    branchId: string; name: string; startsOn: string; endsOn: string; closedById: string | null; reason: string; check: (tx: Prisma.TransactionClient) => Promise<void>;
  }) {
    const startsOn = this.date(input.startsOn), endsOn = this.date(input.endsOn);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${input.branchId}::text, 71031))) AS "period_lock"`;
      await input.check(tx);
      const inTheWay = await tx.financialPeriod.findMany({ where: { branchId: input.branchId, startsOn: { lte: endsOn }, endsOn: { gte: startsOn } } });
      const same = inTheWay.find((p) => p.startsOn.getTime() === startsOn.getTime() && p.endsOn.getTime() === endsOn.getTime());
      if (inTheWay.length > (same ? 1 : 0)) throw new ConflictException('A financial period already overlaps these dates in this branch');
      if (same?.status === 'CLOSED') throw new ConflictException('Financial period is already closed');
      const closing = { status: 'CLOSED' as const, closedAt: new Date(), closedById: input.closedById, closeReason: input.reason, isAutomated: input.closedById === null };
      const period = same
        ? await tx.financialPeriod.update({ where: { id: same.id }, data: { ...closing, reopenedAt: null, reopenedById: null, reopenReason: null } })
        : await tx.financialPeriod.create({ data: { branchId: input.branchId, name: input.name, startsOn, endsOn, createdById: input.closedById, ...closing } });
      await this.audit.record({
        action: 'FINANCIAL_PERIOD_CLOSED', entity: 'financial_period', entityId: period.id, branchId: input.branchId,
        data: { reason: input.reason, startsOn: input.startsOn, endsOn: input.endsOn, automatic: input.closedById === null },
      }, tx);
      return period;
    });
  }
  private date(value: string): Date {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new BadRequestException('Invalid calendar date');
    return date;
  }
}
