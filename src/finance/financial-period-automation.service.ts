import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { localClock } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Idempotent branch-local daily period reconciler.
 * It is invoked only by the opt-in dedicated worker; no API-process timers are used.
 */
@Injectable()
export class FinancialPeriodAutomationService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async runOnce(now = new Date()): Promise<{ branches: number; opened: number; closed: number; skipped: number }> {
    const settings = await this.prisma.financialPeriodSettings.findMany({
      where: { mode: 'AUTO_DAILY' },
      include: { branch: { select: { id: true, timezone: true } } },
      orderBy: { branchId: 'asc' },
    });
    const result = { branches: settings.length, opened: 0, closed: 0, skipped: 0 };
    for (const setting of settings) {
      const outcome = await this.reconcileBranch(setting.branch, now);
      result.opened += outcome === 'OPENED' ? 1 : 0;
      result.closed += outcome === 'CLOSED' ? 1 : 0;
      result.skipped += outcome === 'SKIPPED' ? 1 : 0;
    }
    return result;
  }

  private async reconcileBranch(branch: { id: string; timezone: string }, now: Date): Promise<'OPENED' | 'CLOSED' | 'SKIPPED'> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branch.id}, 71031))`;
      // Re-read mode after taking the same lock used by settings changes and ledger writers.
      const current = await tx.financialPeriodSettings.findUnique({ where: { branchId: branch.id } });
      if (current?.mode !== 'AUTO_DAILY') return 'SKIPPED';

      const clock = localClock(branch.timezone, now);
      const [hours, closure] = await Promise.all([
        tx.branchOpeningHours.findMany({ where: { branchId: branch.id, weekday: clock.weekday }, select: { openMinute: true, closeMinute: true } }),
        tx.branchClosure.findFirst({ where: { branchId: branch.id, startsOn: { lte: new Date(`${clock.date}T00:00:00.000Z`) }, endsOn: { gte: new Date(`${clock.date}T00:00:00.000Z`) } }, select: { id: true } }),
      ]);
      // No schedule means "always open" for branch operations, but has no safe period boundary.
      if (hours.length === 0 || closure) return 'SKIPPED';
      const firstOpen = Math.min(...hours.map((interval) => interval.openMinute));
      const finalClose = Math.max(...hours.map((interval) => interval.closeMinute));
      const date = new Date(`${clock.date}T00:00:00.000Z`);
      const existing = await tx.financialPeriod.findUnique({ where: { branchId_startsOn: { branchId: branch.id, startsOn: date } } });

      if (clock.minute >= firstOpen && clock.minute < finalClose) {
        if (existing) return 'SKIPPED';
        const period = await tx.financialPeriod.create({
          data: { branchId: branch.id, name: `Daily ${clock.date}`, startsOn: date, endsOn: date },
        });
        await this.audit.record({
          action: 'FINANCIAL_PERIOD_AUTO_OPENED', entity: 'financial_period', entityId: period.id, branchId: branch.id,
          data: { date: clock.date, timezone: branch.timezone, scheduledOpenMinute: firstOpen, source: 'AUTO_DAILY_WORKER' },
        }, tx);
        return 'OPENED';
      }

      if (clock.minute >= finalClose && existing?.status === 'OPEN') {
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
      return 'SKIPPED';
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
