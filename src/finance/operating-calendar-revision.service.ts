import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { addDays, fromDbDate, isDateString, isValidTimeZone, todayIn, toDbDate } from '../common/dates';
import { validateWeek, type OpeningInterval } from '../org/branch-schedule';
import type { ReconcileOperatingCalendarDto } from './financial-period.dto';
import { AuditService } from '../audit/audit.service';
import { assertBranch, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;
type CalendarSource = 'AUTO_DAILY_ACTIVATION' | 'BRANCH_HOURS_UPDATED' | 'BRANCH_CLOSURE_CREATED' | 'BRANCH_CLOSURE_DELETED' | 'BRANCH_TIMEZONE_UPDATED' | 'LEGACY_RECONCILIATION';
type OperatingCalendarClosure = { startsOn: string; endsOn: string; reason: string };
export type OperatingCalendarSnapshot = { timezone: string; weeklyHours: OpeningInterval[]; closures: OperatingCalendarClosure[] };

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
    if (!isDateString(effectiveFrom) || !reason.trim()) {
      throw new BadRequestException('A valid effective date and reason are required for an operating calendar revision');
    }
    let effectiveDate = toDbDate(effectiveFrom);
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
      // Before a future AUTO_DAILY activation date, ordinary configuration edits
      // replace the pending snapshot at that same effective date. An activation itself
      // cannot start earlier than the calendar evidence that will govern it.
      if (previous.effectiveFrom > effectiveDate && source === 'AUTO_DAILY_ACTIVATION') {
        throw new ConflictException('AUTO_DAILY activation cannot precede the scheduled operating calendar revision');
      }
      if (previous.effectiveFrom > effectiveDate) effectiveDate = previous.effectiveFrom;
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
        effectiveFrom: fromDbDate(revision.effectiveFrom), timezone: branch.timezone, source, reason: reason.trim(),
        weeklyIntervalCount: weeklyHours.length, closureCount: closures.length,
        supersedesRevisionId: previous?.id ?? null,
      },
    }, tx);
    return revision;
  }


  async previewReconciliation(staff: StaffContext, branchId: string, dto: ReconcileOperatingCalendarDto) {
    assertBranch(staff, branchId);
    this.validateReconciliation(dto);
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, timezone: true } });
    if (!branch) throw new NotFoundException('Branch not found');
    if (dto.endsOn >= todayIn(branch.timezone)) throw new BadRequestException('Legacy calendar reconciliation is limited to completed past dates');
    const endsOnExclusive = addDays(dto.endsOn, 1);
    const overlapCandidates = await this.prisma.operatingCalendarRevision.findMany({
      where: {
        branchId,
        effectiveFrom: { lt: toDbDate(endsOnExclusive) },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: toDbDate(dto.startsOn) } }],
      },
      select: { id: true, effectiveFrom: true, effectiveTo: true },
    });
    const overlaps = overlapCandidates.filter(revision => !revision.effectiveTo || revision.effectiveTo > revision.effectiveFrom);
    const months: string[] = [];
    const start = dto.startsOn.slice(0, 7);
    const end = dto.endsOn.slice(0, 7);
    let [year, month] = start.split('-').map(Number);
    const [endYear, endMonth] = end.split('-').map(Number);
    while (year < endYear || (year === endYear && month <= endMonth)) {
      months.push(`${year}-${String(month).padStart(2, '0')}`);
      month += 1;
      if (month > 12) { month = 1; year += 1; }
    }
    return {
      branchId, startsOn: dto.startsOn, endsOn: dto.endsOn, effectiveToExclusive: endsOnExclusive,
      affectedMonths: months, overlappingRevisionCount: overlaps.length,
      overlappingRevisions: overlaps.map(revision => ({
        id: revision.id,
        effectiveFrom: fromDbDate(revision.effectiveFrom),
        effectiveTo: revision.effectiveTo ? fromDbDate(revision.effectiveTo) : null,
      })),
      canConfirm: overlaps.length === 0, evidenceReference: dto.evidenceReference,
    };
  }

  async reconcileLegacy(staff: StaffContext, branchId: string, dto: ReconcileOperatingCalendarDto) {
    assertBranch(staff, branchId);
    if (dto.confirmed !== true) throw new BadRequestException('Explicit confirmation is required to record historical calendar evidence');
    this.validateReconciliation(dto);
    const endsOnExclusive = addDays(dto.endsOn, 1);
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true, timezone: true } });
      if (!branch) throw new ConflictException('Branch not found');
      if (dto.endsOn >= todayIn(branch.timezone)) throw new BadRequestException('Legacy calendar reconciliation is limited to completed past dates');
      const overlapCandidates = await tx.operatingCalendarRevision.findMany({
        where: {
          branchId,
          effectiveFrom: { lt: toDbDate(endsOnExclusive) },
          OR: [{ effectiveTo: null }, { effectiveTo: { gt: toDbDate(dto.startsOn) } }],
        },
        select: { effectiveFrom: true, effectiveTo: true },
      });
      const overlaps = overlapCandidates.some(revision => !revision.effectiveTo || revision.effectiveTo > revision.effectiveFrom);
      if (overlaps) throw new ConflictException('Historical evidence overlaps an existing calendar revision; reconcile only uncovered dates');
      const revision = await tx.operatingCalendarRevision.create({
        data: {
          branchId, effectiveFrom: toDbDate(dto.startsOn), effectiveTo: toDbDate(endsOnExclusive),
          timezone: dto.timezone,
          weeklyHours: dto.weeklyHours as unknown as Prisma.InputJsonValue,
          closures: dto.closures as unknown as Prisma.InputJsonValue,
          source: 'LEGACY_RECONCILIATION', reason: dto.reason.trim(),
          evidenceReference: dto.evidenceReference.trim(), actorId: staff.userId,
        },
      });
      await this.audit.record({
        action: 'OPERATING_CALENDAR_LEGACY_RECONCILED',
        entity: 'operating_calendar_revision', entityId: revision.id, branchId,
        data: {
          startsOn: dto.startsOn, endsOn: dto.endsOn, timezone: dto.timezone,
          evidenceReference: dto.evidenceReference.trim(), reason: dto.reason.trim(),
          weeklyIntervalCount: dto.weeklyHours.length, closureCount: dto.closures.length,
          confirmed: true,
        },
      }, tx);
      return revision;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  private validateReconciliation(dto: ReconcileOperatingCalendarDto) {
    if (!isDateString(dto.startsOn) || !isDateString(dto.endsOn) || dto.endsOn < dto.startsOn) {
      throw new BadRequestException('Historical evidence must use a valid inclusive date range');
    }
    if (!isValidTimeZone(dto.timezone)) throw new BadRequestException('timezone must be a valid IANA time zone');
    const intervals: OpeningInterval[] = dto.weeklyHours.map(h => ({
      weekday: h.weekday, openMinute: h.openMinute, closeMinute: h.closeMinute,
    }));
    const scheduleProblem = validateWeek(intervals);
    if (scheduleProblem) throw new BadRequestException(scheduleProblem);
    for (const closure of dto.closures) {
      if (!isDateString(closure.startsOn) || !isDateString(closure.endsOn) || closure.endsOn < closure.startsOn || !closure.reason.trim()) {
        throw new BadRequestException('Historical closure evidence contains an invalid date range or reason');
      }
    }
    if (!dto.evidenceReference.trim() || !dto.reason.trim()) throw new BadRequestException('Evidence reference and reconciliation reason are required');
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
      if (to <= from || to <= cursor) continue;
      if (from > cursor) return false;
      if (to > cursor) cursor = to;
      if (cursor >= endExclusive) return true;
    }
    return false;
  }


  async snapshotForDate(tx: Tx, branchId: string, date: string): Promise<OperatingCalendarSnapshot | null> {
    if (!isDateString(date)) return null;
    const revision = await tx.operatingCalendarRevision.findFirst({
      where: {
        branchId,
        effectiveFrom: { lte: toDbDate(date) },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: toDbDate(date) } }],
      },
      orderBy: [{ effectiveFrom: 'desc' }, { recordedAt: 'desc' }],
    });
    return revision ? this.parseSnapshot(revision) : null;
  }

  private parseSnapshot(revision: { timezone: string; weeklyHours: Prisma.JsonValue; closures: Prisma.JsonValue }): OperatingCalendarSnapshot | null {
    const hours = Array.isArray(revision.weeklyHours) ? revision.weeklyHours as unknown as OpeningInterval[] : null;
    const closures = Array.isArray(revision.closures) ? revision.closures as unknown as OperatingCalendarClosure[] : null;
    if (!hours || !closures || typeof revision.timezone !== 'string' || !isValidTimeZone(revision.timezone)) return null;
    const validHours = hours.every(h =>
      h && Number.isInteger(h.weekday) && h.weekday >= 0 && h.weekday <= 6 &&
      Number.isInteger(h.openMinute) && h.openMinute >= 0 && h.openMinute <= 1439 &&
      Number.isInteger(h.closeMinute) && h.closeMinute >= 1 && h.closeMinute <= 1440 &&
      h.closeMinute > h.openMinute,
    );
    const validClosures = closures.every(closure =>
      closure && isDateString(closure.startsOn) && isDateString(closure.endsOn) &&
      closure.endsOn >= closure.startsOn && typeof closure.reason === 'string' && Boolean(closure.reason.trim()),
    );
    if (!validHours || validateWeek(hours) || !validClosures) return null;
    return { timezone: revision.timezone, weeklyHours: hours, closures };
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
      if (to <= from || to <= cursor) continue;
      if (from > cursor) return null;
      const segmentEnd = to < endExclusive ? to : endExclusive;
      const snapshot = this.parseSnapshot(revision);
      if (!snapshot) return null;
      const hours = snapshot.weeklyHours;
      const closures = snapshot.closures;
      for (let date = cursor; date < segmentEnd; date = addDays(date, 1)) {
        const weekday = new Date(date + 'T00:00:00.000Z').getUTCDay();
        const closed = closures.some(c => c.startsOn <= date && c.endsOn >= date);
        // The legacy/current branch schedule defines an empty interval list as
        // "always open". A missing revision is represented by a coverage gap, not [].
        const open = hours.length === 0 || hours.some(h => h.weekday === weekday);
        if (!closed && open) expected.push(date);
      }
      cursor = segmentEnd;
      if (cursor >= endExclusive) return expected;
    }
    return null;
  }
}
