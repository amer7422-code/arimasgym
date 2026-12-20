import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { addDays, fromDbDate, toDbDate } from '../common/dates';
import { AuditService } from '../audit/audit.service';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;
type CalendarSource = 'AUTO_DAILY_ACTIVATION' | 'BRANCH_HOURS_UPDATED' | 'BRANCH_CLOSURE_CREATED' | 'BRANCH_CLOSURE_DELETED' | 'BRANCH_TIMEZONE_UPDATED';

@Injectable()
export class OperatingCalendarRevisionService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list(staff: StaffContext, branchId: string) {
    assertBranch(staff, branchId);
    return this.prisma.operatingCalendarRevision.findMany({
      where: { branchId }, orderBy: [{ effectiveFrom: 'desc' }, { recordedAt: 'desc' }],
    });
  }

  async appendCurrentSnapshot(
    tx: Tx,
    branchId: string,
    effectiveFrom: string,
    actorId: string | null,
    source: CalendarSource,
    reason: string,
  ) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) || !reason.trim()) {
      throw new BadRequestException('A valid effective date and reason are required for an operating calendar revision');
    }
    const effectiveDate = toDbDate(effectiveFrom);
    const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { timezone: true } });
    if (!branch) throw new ConflictException('Branch not found while recording operating calendar history');
    const [weeklyHours, closures] = await Promise.all([
      tx.branchOpeningHours.findMany({
        where: { branchId }, orderBy: [{ weekday: 'asc' }, { openMinute: 'asc' }],
        select: { weekday: true, openMinute: true, closeMinute: true },
      }),
      tx.branchClosure.findMany({
        where: { branchId }, orderBy: [{ startsOn: 'asc' }, { endsOn: 'asc' }],
        select: { startsOn: true, endsOn: true, reason: true },
      }),
    ]);
    const previous = await tx.operatingCalendarRevision.findFirst({
      where: { branchId, effectiveTo: null }, orderBy: [{ effectiveFrom: 'desc' }, { recordedAt: 'desc' }],
    });
    if (previous) {
      if (previous.effectiveFrom > effectiveDate) {
        throw new ConflictException('Operating calendar effective dates cannot move backwards');
      }
      await tx.operatingCalendarRevision.update({
        where: { id: previous.id }, data: { effectiveTo: effectiveDate },
      });
    }
    const revision = await tx.operatingCalendarRevision.create({
      data: {
        branchId, effectiveFrom: effectiveDate, timezone: branch.timezone,
        weeklyHours: weeklyHours as unknown as Prisma.InputJsonValue,
        closures: closures.map(c => ({
          startsOn: fromDbDate(c.startsOn), endsOn: fromDbDate(c.endsOn), reason: c.reason,
        })) as unknown as Prisma.InputJsonValue,
        source, actorId, reason: reason.trim(),
      },
    });
    await this.audit.record({
      action: 'OPERATING_CALENDAR_REVISION_CREATED',
      entity: 'operating_calendar_revision',
      entityId: revision.id,
      branchId,
      data: {
        effectiveFrom, timezone: branch.timezone, source, reason: reason.trim(),
        weeklyIntervalCount: weeklyHours.length, closureCount: closures.length,
        supersedesRevisionId: previous?.id ?? null,
      },
    }, tx);
    return revision;
  }

  async hasCompleteCoverage(tx: Tx, branchId: string, startsOn: Date, endsOnInclusive: Date): Promise<boolean> {
    const start = startsOn.toISOString().slice(0, 10);
    const endExclusive = addDays(endsOnInclusive.toISOString().slice(0, 10), 1);
    const revisions = await tx.operatingCalendarRevision.findMany({
      where: { branchId, effectiveFrom: { lt: toDbDate(endExclusive) }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: toDbDate(start) } }] },
      orderBy: [{ effectiveFrom: 'asc' }, { recordedAt: 'asc' }],
      select: { effectiveFrom: true, effectiveTo: true },
    });
    let cursor = start;
    for (const revision of revisions) {
      const from = fromDbDate(revision.effectiveFrom);
      const to = revision.effectiveTo ? fromDbDate(revision.effectiveTo) : '9999-12-31';
      if (to <= cursor) continue;
      if (from > cursor) return false;
      if (to > cursor) cursor = to;
      if (cursor >= endExclusive) return true;
    }
    return false;
  }

  async expectedOperatingDates(tx: Tx, branchId: string, startsOn: Date, endsOnInclusive: Date): Promise<string[] | null> {
    const start = startsOn.toISOString().slice(0, 10);
    const endExclusive = addDays(endsOnInclusive.toISOString().slice(0, 10), 1);
    const revisions = await tx.operatingCalendarRevision.findMany({
      where: { branchId, effectiveFrom: { lt: toDbDate(endExclusive) }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: toDbDate(start) } }] },
      orderBy: [{ effectiveFrom: 'asc' }, { recordedAt: 'asc' }],
    });
    const expected: string[] = [];
    let cursor = start;
    for (const revision of revisions) {
      const from = fromDbDate(revision.effectiveFrom);
      const to = revision.effectiveTo ? fromDbDate(revision.effectiveTo) : '9999-12-31';
      if (to <= cursor) continue;
      if (from > cursor) return null;
      const segmentEnd = to < endExclusive ? to : endExclusive;
      const hours = Array.isArray(revision.weeklyHours) ? revision.weeklyHours as Array<{weekday:number;openMinute:number;closeMinute:number}> : null;
      const closures = Array.isArray(revision.closures) ? revision.closures as Array<{startsOn:string;endsOn:string}> : null;
      if (!hours || !closures) return null;
      for (let date = cursor; date < segmentEnd; date = addDays(date, 1)) {
        const weekday = new Date(date + 'T00:00:00.000Z').getUTCDay();
        const closed = closures.some(c => c.startsOn <= date && c.endsOn >= date);
        if (!closed && hours.some(h => h.weekday === weekday)) expected.push(date);
      }
      cursor = segmentEnd;
      if (cursor >= endExclusive) return expected;
    }
    return null;
  }
}
