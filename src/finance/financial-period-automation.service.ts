import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { addDays, toDbDate } from '../common/dates';
import { localClock } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Idempotent branch-local daily period reconciler.
 * It is invoked only by the opt-in dedicated worker; no API-process timers are used.
 */
@Injectable()
export class FinancialPeriodAutomationService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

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
      // Re-read mode after taking the same lock used by settings changes and ledger writers.
      const current = await tx.financialPeriodSettings.findUnique({ where: { branchId: branch.id } });
      if (current?.mode !== 'AUTO_DAILY' || !branch.isActive) return 'SKIPPED';

      const now = requestedNow ?? new Date();
      const clock = localClock(branch.timezone, now);
      const previousDate = addDays(clock.date, -1);
      const previousWeekday = (clock.weekday + 6) % 7;
      const [hours, closure, previousHours] = await Promise.all([
        tx.branchOpeningHours.findMany({ where: { branchId: branch.id, weekday: clock.weekday }, select: { openMinute: true, closeMinute: true } }),
        tx.branchClosure.findFirst({ where: { branchId: branch.id, startsOn: { lte: toDbDate(clock.date) }, endsOn: { gte: toDbDate(clock.date) } }, select: { id: true } }),
        tx.branchOpeningHours.findMany({ where: { branchId: branch.id, weekday: previousWeekday }, select: { openMinute: true, closeMinute: true } }),
      ]);

      // Reconcile yesterday even if the worker missed its closing window while offline.
      // A 24:00 boundary is the same instant as today's midnight; other boundaries may be
      // discovered late, but the audit event records the scheduled minute and reconciliation time.
      const previousFinalClose = previousHours.length ? Math.max(...previousHours.map((interval) => interval.closeMinute)) : null;
      let closedPreviousPeriod = false;
      if (previousFinalClose !== null) {
        const previousPeriod = await tx.financialPeriod.findUnique({
          where: { branchId_startsOn: { branchId: branch.id, startsOn: toDbDate(previousDate) } },
        });
        if (previousPeriod?.status === 'OPEN' && previousPeriod.endsOn.getTime() === toDbDate(previousDate).getTime()) {
          await tx.financialPeriod.update({
            where: { id: previousPeriod.id },
            data: {
              status: 'CLOSED',
              closedAt: now,
              closeReason: previousFinalClose === 1440
                ? 'Automatic close at midnight after a 24:00 scheduled boundary.'
                : 'Automatic close reconciled after the previous scheduled closing boundary.',
            },
          });
          await this.audit.record({
            action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entity: 'financial_period', entityId: previousPeriod.id, branchId: branch.id,
            data: { date: previousDate, timezone: branch.timezone, scheduledCloseMinute: previousFinalClose, source: 'AUTO_DAILY_WORKER', reconciled: previousFinalClose !== 1440 },
          }, tx);
          closedPreviousPeriod = true;
        }
      }

      const date = toDbDate(clock.date);
      const existing = await tx.financialPeriod.findFirst({
        where: { branchId: branch.id, startsOn: { lte: date }, endsOn: { gte: date } },
        orderBy: { startsOn: 'desc' },
      });
      const isDailyPeriod = existing?.startsOn.getTime() === date.getTime() && existing?.endsOn.getTime() === date.getTime();

      if (closure) {
        if (isDailyPeriod && existing?.status === 'OPEN') {
          await tx.financialPeriod.update({
            where: { id: existing.id },
            data: { status: 'CLOSED', closedAt: now, closeReason: 'Automatic close because the branch is closed for this date.' },
          });
          await this.audit.record({
            action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entity: 'financial_period', entityId: existing.id, branchId: branch.id,
            data: { date: clock.date, timezone: branch.timezone, source: 'AUTO_DAILY_BRANCH_CLOSURE' },
          }, tx);
          return 'CLOSED';
        }
        return closedPreviousPeriod ? 'CLOSED' : 'SKIPPED';
      }
      // No schedule means "always open" for branch operations, but has no safe period boundary.
      if (hours.length === 0) return closedPreviousPeriod ? 'CLOSED' : 'SKIPPED';
      const firstOpen = Math.min(...hours.map((interval) => interval.openMinute));
      const finalClose = Math.max(...hours.map((interval) => interval.closeMinute));
      if (clock.minute >= firstOpen && clock.minute < finalClose) {
        if (existing) return 'SKIPPED';
        const period = await tx.financialPeriod.create({
          data: { branchId: branch.id, name: `Daily ${clock.date}`, startsOn: date, endsOn: date },
        });
        await this.audit.record({
          action: 'FINANCIAL_PERIOD_AUTO_OPENED', entity: 'financial_period', entityId: period.id, branchId: branch.id,
          data: { date: clock.date, timezone: branch.timezone, scheduledOpenMinute: firstOpen, source: 'AUTO_DAILY_WORKER' },
        }, tx);
        return closedPreviousPeriod ? 'CLOSED_AND_OPENED' : 'OPENED';
      }

      if (clock.minute >= finalClose && isDailyPeriod && existing?.status === 'OPEN') {
        const closedAt = now;
        await tx.financialPeriod.update({
          where: { id: existing.id },
          data: { status: 'CLOSED', closedAt, closeReason: 'Automatic close at scheduled branch closing time.' },
        });
        await this.audit.record({
          action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entity: 'financial_period', entityId: existing.id, branchId: branch.id,
          data: { date: clock.date, timezone: branch.timezone, scheduledCloseMinute: finalClose, source: 'AUTO_DAILY_WORKER' },
        }, tx);
        return 'CLOSED';
      }
      return closedPreviousPeriod ? 'CLOSED' : 'SKIPPED';
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
