import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { addDays, fromDbDate, localMidnightUtc, toDbDate } from '../common/dates';
import { localClock } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Reconciles the financial calendar, not the branch operating calendar.
 * Every local date from activation is represented, including holidays and fully
 * closed branches. A missed worker run is recovered chronologically under the
 * shared branch lock.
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
      result.opened += outcome.opened;
      result.closed += outcome.closed;
      result.skipped += outcome.skipped ? 1 : 0;
    }
    return result;
  }

  private async reconcileBranch(
    branch: { id: string; timezone: string; isActive: boolean },
    requestedNow?: Date,
  ): Promise<{ opened: number; closed: number; skipped: boolean }> {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branch.id}, 71031))`;
      const [current, currentBranch] = await Promise.all([
        tx.financialPeriodSettings.findUnique({ where: { branchId: branch.id } }),
        tx.branch.findUnique({ where: { id: branch.id }, select: { id: true, timezone: true, isActive: true } }),
      ]);
      if (current?.mode !== 'AUTO_DAILY' || !currentBranch?.isActive || !current.autoDailyEffectiveFrom) {
        return { opened: 0, closed: 0, skipped: true };
      }

      const now = requestedNow ?? new Date();
      const today = localClock(currentBranch.timezone, now).date;
      const activation = fromDbDate(current.autoDailyEffectiveFrom);
      if (today < activation) return { opened: 0, closed: 0, skipped: true };

      let opened = 0;
      let closed = 0;
      let date = activation;
      // Bounded only by the verified activation date and local current date. This
      // deliberately creates every intervening financial day after worker downtime.
      while (date <= today) {
        const dbDate = toDbDate(date);
        const existing = await tx.financialPeriod.findFirst({
          where: { branchId: branch.id, startsOn: { lte: dbDate }, endsOn: { gte: dbDate } },
          orderBy: { startsOn: 'desc' },
        });
        const isExactDaily = existing?.startsOn.getTime() === dbDate.getTime()
          && existing?.endsOn.getTime() === dbDate.getTime();

        if (existing && !isExactDaily) {
          // A manually-defined multi-day period or any overlapping record is not
          // silently rewritten by the worker.
          return { opened, closed, skipped: true };
        }
        if (isExactDaily) {
          if (existing?.isAutomated !== true) {
            return { opened, closed, skipped: true };
          }
          if (existing.status === 'OPEN' && existing.reopenedAt === null && date < today) {
            const boundary = localMidnightUtc(addDays(date, 1), currentBranch.timezone);
            await tx.financialPeriod.update({
              where: { id: existing.id },
              data: {
                status: 'CLOSED',
                closedAt: boundary,
                closeReason: 'Automatically closed at the next branch-local financial day boundary.',
              },
            });
            await this.audit.record({
              action: 'FINANCIAL_PERIOD_AUTO_CLOSED',
              entity: 'financial_period',
              entityId: existing.id,
              branchId: branch.id,
              data: {
                date,
                timezone: currentBranch.timezone,
                source: 'AUTO_DAILY_FINANCIAL_BOUNDARY',
                reconciled: boundary.getTime() < now.getTime(),
                boundaryAt: boundary.toISOString(),
              },
            }, tx);
            closed += 1;
          }
        } else {
          const isPastDate = date < today;
          const boundary = isPastDate ? localMidnightUtc(addDays(date, 1), currentBranch.timezone) : null;
          const period = await tx.financialPeriod.create({
            data: {
              branchId: branch.id,
              name: `Daily ${date}`,
              startsOn: dbDate,
              endsOn: dbDate,
              isAutomated: true,
              ...(isPastDate ? {
                status: 'CLOSED',
                closedAt: boundary,
                closeReason: 'Created by downtime recovery as a completed branch-local financial day.',
              } : {}),
            },
          });
          await this.audit.record({
            action: isPastDate ? 'FINANCIAL_PERIOD_AUTO_CLOSED' : 'FINANCIAL_PERIOD_AUTO_OPENED',
            entity: 'financial_period',
            entityId: period.id,
            branchId: branch.id,
            data: {
              date,
              timezone: currentBranch.timezone,
              source: 'AUTO_DAILY_FINANCIAL_BOUNDARY',
              reconciled: isPastDate,
              ...(boundary ? { boundaryAt: boundary.toISOString() } : {}),
            },
          }, tx);
          if (isPastDate) closed += 1;
          else opened += 1;
        }
        date = addDays(date, 1);
      }

      return { opened, closed, skipped: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
