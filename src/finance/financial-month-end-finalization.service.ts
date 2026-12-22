import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { localClock } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, fromDbDate } from '../common/dates';
import { OperatingCalendarRevisionService } from './operating-calendar-revision.service';

/** Separate month-end control record; it never creates or overlaps operational posting periods. */
@Injectable()
export class FinancialMonthEndFinalizationService {
  private readonly logger = new Logger(FinancialMonthEndFinalizationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly calendarHistory: OperatingCalendarRevisionService,
  ) {}

  async runOnce(now = new Date()): Promise<{ branches: number; finalized: number; blocked: number }> {
    const settings = await this.prisma.financialPeriodSettings.findMany({
      where: { mode: 'AUTO_DAILY' },
      include: { branch: { select: { id: true, timezone: true, isActive: true } } },
      orderBy: { branchId: 'asc' },
    });
    const result = { branches: settings.length, finalized: 0, blocked: 0 };
    for (const setting of settings) {
      if (!setting.branch.isActive) continue;
      const outcome = await this.finalizeBranch(setting.branch.id, setting.branch.timezone, now);
      if (outcome === 'CLOSED') result.finalized += 1;
      if (outcome === 'BLOCKED') {
        result.blocked += 1;
        this.logger.warn(`Month-end finalization blocked by daily periods, manual journals, or missing or ambiguous financial daily periods (branchId=${setting.branch.id})`);
      }
    }
    return result;
  }

  private async finalizeBranch(branchId: string, timezone: string, now: Date): Promise<'CLOSED' | 'BLOCKED' | 'SKIPPED'> {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      const [branch, settings] = await Promise.all([
        tx.branch.findUnique({ where: { id: branchId }, select: { isActive: true, timezone: true } }),
        tx.financialPeriodSettings.findUnique({ where: { branchId }, select: { mode: true, autoDailyEffectiveFrom: true } }),
      ]);
      if (!branch?.isActive || settings?.mode !== 'AUTO_DAILY') return 'SKIPPED';
      const localDate = localClock(branch.timezone || timezone, now).date;
      const [year, month] = localDate.split('-').map(Number);
      const candidates = new Map<string, { year: number; month: number; startsOn: Date; endsOn: Date }>();
      const activationDate = settings.autoDailyEffectiveFrom;
      if (!activationDate) return 'BLOCKED';
      let candidateYear = activationDate.getUTCFullYear();
      let candidateMonth = activationDate.getUTCMonth() + 1;
      while (candidateYear < year || (candidateYear === year && candidateMonth < month)) {
        const startsOn = new Date(Date.UTC(candidateYear, candidateMonth - 1, 1));
        const endsOn = new Date(Date.UTC(candidateYear, candidateMonth, 0));
        const key = `${candidateYear}-${String(candidateMonth).padStart(2, '0')}`;
        candidates.set(key, { year: candidateYear, month: candidateMonth, startsOn, endsOn });
        candidateMonth += 1;
        if (candidateMonth > 12) { candidateMonth = 1; candidateYear += 1; }
      }
      let finalized = 0;
      let blocked = false;
      for (const candidate of [...candidates.values()].sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime())) {
        // The activation month is intentionally partial; leave it unfinalized and allow later complete months.
        if (candidate.startsOn < activationDate) continue;
        const existing = await tx.financialMonthEndFinalization.findUnique({
          where: { branchId_year_month: { branchId, year: candidate.year, month: candidate.month } },
        });
        if (existing) continue;
        const [intersecting, pendingDrafts, monthPeriod] = await Promise.all([
          tx.financialPeriod.findMany({
            where: { branchId, startsOn: { lte: candidate.endsOn }, endsOn: { gte: candidate.startsOn } },
            select: { id: true, startsOn: true, endsOn: true, status: true, isAutomated: true },
          }),
          tx.manualJournalDraft.count({ where: { branchId, status: { in: ['SUBMITTED', 'APPROVED'] } } }),
          tx.financialMonthPeriod.findUnique({ where: { branchId_year_month: { branchId, year: candidate.year, month: candidate.month } } }),
        ]);
        const expectedDates = await this.calendarHistory.expectedOperatingDates(tx, branchId, candidate.startsOn, candidate.endsOn);
        // Only dates proven as operating days by complete historical calendar coverage
        // require an automated daily period. Closed weekdays and recorded closures do not.
        // A coverage gap or invalid historical snapshot fails closed.
        const missingOrAmbiguous = expectedDates === null || expectedDates.some(date => {
          const matches = intersecting.filter(p =>
            p.startsOn.toISOString().slice(0, 10) <= date &&
            p.endsOn.toISOString().slice(0, 10) >= date,
          );
          return matches.length !== 1 ||
            matches[0].startsOn.toISOString().slice(0, 10) !== date ||
            matches[0].endsOn.toISOString().slice(0, 10) !== date ||
            !matches[0].isAutomated || matches[0].status !== 'CLOSED';
        });
        if (!monthPeriod || monthPeriod.status !== 'CLOSED' ||
            intersecting.some(p => p.status !== 'CLOSED') || pendingDrafts > 0 || missingOrAmbiguous) {
          blocked = true;
          this.logger.warn(`Month-end finalization blocked by incomplete daily/monthly periods or pending manual journals (branchId=${branchId}, year=${candidate.year}, month=${candidate.month})`);
          break;
        }
        await tx.financialMonthEndFinalization.create({
          data: {
            branchId, year: candidate.year, month: candidate.month,
            startsOn: candidate.startsOn, endsOn: candidate.endsOn,
            status: 'CLOSED', source: 'AUTO_MONTH_END_WORKER',
          },
        });
        await this.audit.record({
          action: 'FINANCIAL_MONTH_END_AUTO_FINALIZED',
          entity: 'financial_month_end_finalization',
          entityId: `${branchId}:${candidate.year}-${String(candidate.month).padStart(2, '0')}`,
          branchId,
          data: { year: candidate.year, month: candidate.month, expectedFinancialDates: expectedDates?.length ?? 0, source: 'AUTO_MONTH_END_WORKER' },
        }, tx);
        finalized += 1;
      }
      if (blocked) return 'BLOCKED';
      return finalized > 0 ? 'CLOSED' : 'SKIPPED';
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }


  async inspectMonth(staff: StaffContext, branchId: string, year: number, month: number) {
    assertBranch(staff, branchId);
    if (!Number.isInteger(year) || year < 2000 || year > 9999 || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new BadRequestException('year and month must identify a valid calendar month');
    }
    const startsOn = new Date(Date.UTC(year, month - 1, 1));
    const endsOn = new Date(Date.UTC(year, month, 0));
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      const [branch, settings, existing] = await Promise.all([
        tx.branch.findUnique({ where: { id: branchId }, select: { id: true, timezone: true } }),
        tx.financialPeriodSettings.findUnique({ where: { branchId }, select: { mode: true, autoDailyEffectiveFrom: true } }),
        tx.financialMonthEndFinalization.findUnique({ where: { branchId_year_month: { branchId, year, month } } }),
      ]);
      if (!branch) throw new NotFoundException('Branch not found');
      const reasons: string[] = [];
      if (settings?.mode !== 'AUTO_DAILY') reasons.push('AUTO_DAILY_NOT_ENABLED');
      else if (!settings.autoDailyEffectiveFrom) reasons.push('AUTO_DAILY_EFFECTIVE_DATE_MISSING');
      else if (startsOn < settings.autoDailyEffectiveFrom) reasons.push('PARTIAL_ACTIVATION_MONTH');
      if (reasons.length) return {
        branchId, year, month, eligible: false, alreadyFinalized: Boolean(existing),
        expectedFinancialDateCount: null, missingExpectedDates: [], nonClosedPeriodIds: [],
        pendingJournalDrafts: 0, reasons,
      };
      const [periods, pendingJournalDrafts, monthPeriod] = await Promise.all([
        tx.financialPeriod.findMany({
          where: { branchId, startsOn: { lte: endsOn }, endsOn: { gte: startsOn } },
          select: { id: true, startsOn: true, endsOn: true, status: true, isAutomated: true },
        }),
        tx.manualJournalDraft.count({ where: { branchId, status: { in: ['SUBMITTED', 'APPROVED'] } } }),
        tx.financialMonthPeriod.findUnique({ where: { branchId_year_month: { branchId, year, month } } }),
      ]);
      const expectedDates = await this.calendarHistory.expectedOperatingDates(tx, branchId, startsOn, endsOn);
      if (expectedDates === null) reasons.push('OPERATING_CALENDAR_COVERAGE_INCOMPLETE');
      const missingExpectedDates = (expectedDates ?? []).filter(date => {
        const matches = periods.filter(period =>
          period.startsOn.toISOString().slice(0, 10) <= date &&
          period.endsOn.toISOString().slice(0, 10) >= date,
        );
        return matches.length !== 1 ||
          matches[0].startsOn.toISOString().slice(0, 10) !== date ||
          matches[0].endsOn.toISOString().slice(0, 10) !== date ||
          !matches[0].isAutomated || matches[0].status !== 'CLOSED';
      });
      if (missingExpectedDates.length) reasons.push('MISSING_OR_AMBIGUOUS_AUTOMATED_DAILY_PERIOD');
      const nonClosedPeriodIds = periods.filter(period => period.status !== 'CLOSED').map(period => period.id);
      if (nonClosedPeriodIds.length) reasons.push('NON_CLOSED_FINANCIAL_PERIOD');
      if (pendingJournalDrafts > 0) reasons.push('PENDING_MANUAL_JOURNAL_DRAFTS');
      if (!monthPeriod || monthPeriod.status !== 'CLOSED') reasons.push('MONTH_FINANCIAL_PERIOD_NOT_CLOSED');
      return {
        branchId, year, month, eligible: reasons.length === 0, alreadyFinalized: Boolean(existing),
        expectedFinancialDateCount: expectedDates?.length ?? null, missingExpectedDates,
        nonClosedPeriodIds, pendingJournalDrafts, reasons,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async list(staff: StaffContext, branchId: string) {
    assertBranch(staff, branchId);
    if (!canAccessBranch(staff, branchId)) return [];
    return this.prisma.financialMonthEndFinalization.findMany({
      where: { branchId }, orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
  }
}
