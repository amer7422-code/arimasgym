import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { toDbDate } from '../common/dates';
import { localClock } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';
import { OperatingCalendarRevisionService } from './operating-calendar-revision.service';

/**
 * Idempotent branch-local daily period reconciler.
 * It is invoked only by the opt-in dedicated worker; no API-process timers are used.
 */
@Injectable()
export class FinancialPeriodAutomationService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly calendarHistory: OperatingCalendarRevisionService) {}

  async runOnce(now?: Date): Promise<{ branches: number; opened: number; closed: number; skipped: number }> {
    const settings = await this.prisma.financialPeriodSettings.findMany({
      where: { mode: 'AUTO_DAILY' },
      include: { branch: { select: { id: true, timezone: true, isActive: true } } },
      orderBy: { branchId: 'asc' },
    });
    const result = { branches: settings.length, opened: 0, closed: 0, skipped: 0 };
    for (const setting of settings) {
      const outcome = await this.reconcileBranch(setting.branch, now);
      result.opened += outcome === 'OPENED' || outcome === 'CLOSED_AND_OPENED' ? 1 : 0;
      result.closed += outcome === 'CLOSED' || outcome === 'CLOSED_AND_OPENED' ? 1 : 0;
      result.skipped += outcome === 'SKIPPED' ? 1 : 0;
    }
    return result;
  }

  private async reconcileBranch(branch: { id: string; timezone: string; isActive: boolean }, requestedNow?: Date): Promise<'OPENED' | 'CLOSED' | 'CLOSED_AND_OPENED' | 'SKIPPED'> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branch.id}, 71031))`;
      // Re-read both settings and branch state after taking the shared lock. The initial
      // worker query is only a candidate list and may be stale after a branch is disabled.
      const [current, currentBranch] = await Promise.all([
        tx.financialPeriodSettings.findUnique({ where: { branchId: branch.id } }),
        tx.branch.findUnique({ where: { id: branch.id }, select: { id: true, timezone: true, isActive: true } }),
      ]);
      if (current?.mode !== 'AUTO_DAILY' || !currentBranch?.isActive) return 'SKIPPED';

      const now = requestedNow ?? new Date();
      const clock = localClock(currentBranch.timezone, now);
      // Legacy AUTO_DAILY settings without a verified activation date must remain inert.
      // They are repaired explicitly through finance settings before the worker may run.
      if (!current.autoDailyEffectiveFrom || clock.date < current.autoDailyEffectiveFrom.toISOString().slice(0, 10)) return 'SKIPPED';
      const date = toDbDate(clock.date);
      // Automation must use the same effective-dated snapshot that month-end uses.
      // Mutable current settings may already contain tomorrow's schedule or closure edits.
      const snapshot = await this.calendarHistory.snapshotForDate(tx, branch.id, clock.date);
      if (!snapshot || snapshot.timezone !== currentBranch.timezone) return 'SKIPPED';
      const hours = snapshot.weeklyHours
        .filter(interval => interval.weekday === clock.weekday)
        .map(interval => ({ openMinute: interval.openMinute, closeMinute: interval.closeMinute }));
      const closure = snapshot.closures.some(item => item.startsOn <= clock.date && item.endsOn >= clock.date);
      // Automated daily periods have no human creator. Catch up every stale daily period,
      // not just yesterday, after a worker outage spanning multiple days.
      const stalePeriods = await tx.financialPeriod.findMany({
        where: { branchId: branch.id, status: 'OPEN', isAutomated: true, reopenedAt: null, startsOn: { gte: current.autoDailyEffectiveFrom }, endsOn: { lt: date } },
        select: { id: true, startsOn: true, endsOn: true },
        orderBy: { startsOn: 'asc' },
      });

      let closedPreviousPeriod = false;
      for (const stalePeriod of stalePeriods) {
        if (stalePeriod.startsOn.getTime() !== stalePeriod.endsOn.getTime()) continue;
        // A stale automated period is always from a prior branch-local date. Close it
        // even if the weekly schedule was edited during worker downtime; current hours
        // cannot reliably reconstruct the historical boundary.
        await tx.financialPeriod.update({
          where: { id: stalePeriod.id },
          data: {
            status: 'CLOSED',
            closedAt: now,
            closeReason: 'Automatic close reconciled after the prior branch-local date.',
          },
        });
        await this.audit.record({
          action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entity: 'financial_period', entityId: stalePeriod.id, branchId: branch.id,
          data: {
            date: stalePeriod.startsOn.toISOString().slice(0, 10),
            timezone: currentBranch.timezone,
            source: 'AUTO_DAILY_WORKER',
            reconciled: true,
            historicalScheduleBoundaryAvailable: false,
          },
        }, tx);
        closedPreviousPeriod = true;
      }

      const existing = await tx.financialPeriod.findFirst({
        where: { branchId: branch.id, startsOn: { lte: date }, endsOn: { gte: date } },
        orderBy: { startsOn: 'desc' },
      });
      const isDailyPeriod = existing?.startsOn.getTime() === date.getTime() && existing?.endsOn.getTime() === date.getTime();

      if (closure) {
        if (isDailyPeriod && existing?.isAutomated === true && existing.status === 'OPEN' && existing.reopenedAt === null) {
          await tx.financialPeriod.update({
            where: { id: existing.id },
            data: { status: 'CLOSED', closedAt: now, closeReason: 'Automatic close because the branch is closed for this date.' },
          });
          await this.audit.record({
            action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entity: 'financial_period', entityId: existing.id, branchId: branch.id,
            data: { date: clock.date, timezone: currentBranch.timezone, source: 'AUTO_DAILY_BRANCH_CLOSURE' },
          }, tx);
          return 'CLOSED';
        }
        return closedPreviousPeriod ? 'CLOSED' : 'SKIPPED';
      }
      // No schedule means "always open" for branch operations, but has no safe period boundary.
      if (hours.length === 0) return closedPreviousPeriod ? 'CLOSED' : 'SKIPPED';
      const firstOpen = Math.min(...hours.map((interval) => interval.openMinute));
      const finalClose = Math.max(...hours.map((interval) => interval.closeMinute));
      if (hours.some((interval) => clock.minute >= interval.openMinute && clock.minute < interval.closeMinute)) {
        if (existing) return 'SKIPPED';
        const period = await tx.financialPeriod.create({
          data: { branchId: branch.id, name: `Daily ${clock.date}`, startsOn: date, endsOn: date, isAutomated: true },
        });
        await this.audit.record({
          action: 'FINANCIAL_PERIOD_AUTO_OPENED', entity: 'financial_period', entityId: period.id, branchId: branch.id,
          data: { date: clock.date, timezone: currentBranch.timezone, scheduledOpenMinute: firstOpen, source: 'AUTO_DAILY_WORKER' },
        }, tx);
        return closedPreviousPeriod ? 'CLOSED_AND_OPENED' : 'OPENED';
      }

      if (clock.minute >= finalClose && isDailyPeriod && existing?.isAutomated === true && existing.status === 'OPEN' && existing.reopenedAt === null) {
        const closedAt = now;
        await tx.financialPeriod.update({
          where: { id: existing.id },
          data: { status: 'CLOSED', closedAt, closeReason: 'Automatic close at scheduled branch closing time.' },
        });
        await this.audit.record({
          action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entity: 'financial_period', entityId: existing.id, branchId: branch.id,
          data: { date: clock.date, timezone: currentBranch.timezone, scheduledCloseMinute: finalClose, source: 'AUTO_DAILY_WORKER' },
        }, tx);
        return 'CLOSED';
      }
      return closedPreviousPeriod ? 'CLOSED' : 'SKIPPED';
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
