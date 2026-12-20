import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, type StaffContext } from '../auth/staff-scope';
import { localClock } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';

/** Separate month-end control record; it never creates or overlaps operational posting periods. */
@Injectable()
export class FinancialMonthEndFinalizationService {
  private readonly logger = new Logger(FinancialMonthEndFinalizationService.name);

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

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
        this.logger.warn(`Month-end finalization blocked by daily periods, manual journals, or unproven historical operating dates (branchId=${setting.branch.id})`);
      }
    }
    return result;
  }

  private async finalizeBranch(branchId: string, timezone: string, now: Date): Promise<'CLOSED' | 'BLOCKED' | 'SKIPPED'> {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 71031))`;
      const [branch, settings] = await Promise.all([
        tx.branch.findUnique({ where: { id: branchId }, select: { isActive: true, timezone: true } }),
        tx.financialPeriodSettings.findUnique({ where: { branchId }, select: { mode: true } }),
      ]);
      if (!branch?.isActive || settings?.mode !== 'AUTO_DAILY') return 'SKIPPED';
      const localDate = localClock(branch.timezone || timezone, now).date;
      const [year, month] = localDate.split('-').map(Number);
      const currentMonthStart = new Date(Date.UTC(year, month - 1, 1));
      const periods = await tx.financialPeriod.findMany({
        where: { branchId, isAutomated: true, startsOn: { lt: currentMonthStart } },
        select: { startsOn: true, endsOn: true, status: true },
        orderBy: { startsOn: 'asc' },
      });
      const candidates = new Map<string, { year: number; month: number; startsOn: Date; endsOn: Date }>();
      if (periods.length > 0) {
        let candidateYear = periods[0].startsOn.getUTCFullYear();
        let candidateMonth = periods[0].startsOn.getUTCMonth() + 1;
        while (candidateYear < year || (candidateYear === year && candidateMonth < month)) {
          const startsOn = new Date(Date.UTC(candidateYear, candidateMonth - 1, 1));
          const endsOn = new Date(Date.UTC(candidateYear, candidateMonth, 0));
          const key = `${candidateYear}-${String(candidateMonth).padStart(2, '0')}`;
          candidates.set(key, { year: candidateYear, month: candidateMonth, startsOn, endsOn });
          candidateMonth += 1;
          if (candidateMonth > 12) { candidateMonth = 1; candidateYear += 1; }
        }
      }
      let finalized = 0;
      let blocked = false;
      for (const candidate of [...candidates.values()].sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime())) {
        const existing = await tx.financialMonthEndFinalization.findUnique({
          where: { branchId_year_month: { branchId, year: candidate.year, month: candidate.month } },
        });
        if (existing) continue;
        const [intersecting, pendingDrafts] = await Promise.all([
          tx.financialPeriod.findMany({
            where: { branchId, startsOn: { lte: candidate.endsOn }, endsOn: { gte: candidate.startsOn } },
            select: { status: true },
          }),
          tx.manualJournalDraft.count({ where: { branchId, status: { in: ['SUBMITTED', 'APPROVED'] } } }),
        ]);
        if (intersecting.some(p => p.status !== 'CLOSED') || pendingDrafts > 0) {
          blocked = true;
          break;
        }
        // Fail closed until historical operating schedules and closures are versioned.
        // BranchOpeningHours/BranchClosure are mutable current-state data, so they
        // cannot prove which local dates were expected to have an AUTO_DAILY period
        // in a past month. Existing CLOSED rows alone are not a completeness proof.
        this.logger.warn(
          `Month-end finalization requires historical schedule reconciliation; no effective-dated schedule history is available (branchId=${branchId}, year=${candidate.year}, month=${candidate.month})`,
        );
        blocked = true;
        break;
        const record = await tx.financialMonthEndFinalization.create({
          data: { branchId, year: candidate.year, month: candidate.month, startsOn: candidate.startsOn, endsOn: candidate.endsOn },
        });
        await this.audit.record({
          action: 'FINANCIAL_MONTH_END_AUTO_CLOSED', entity: 'financial_month_end_finalization',
          entityId: record.id, branchId,
          actorUserId: null,
          actorRoles: ['SYSTEM'],
          data: { year: candidate.year, month: candidate.month, timezone: branch.timezone, source: 'AUTO_MONTH_END_WORKER' },
        }, tx);
        finalized += 1;
      }
      if (blocked) return 'BLOCKED';
      return finalized > 0 ? 'CLOSED' : 'SKIPPED';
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
