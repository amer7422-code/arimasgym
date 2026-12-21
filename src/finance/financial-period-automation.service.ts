import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { addDays, toDbDate } from '../common/dates';
import { localClock } from '../org/branch-schedule';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Reconciles one financial period for every branch-local calendar date.
 * Branch opening hours and closures are deliberately not consulted here.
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
      result.skipped += outcome.skipped;
    }
    return result;
  }

  private async reconcileBranch(
    branch: { id: string; timezone: string; isActive: boolean },
    requestedNow?: Date,
  ): Promise<{ opened: number; closed: number; skipped: number }> {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branch.id}, 71031))`;
      const [settings, currentBranch] = await Promise.all([
        tx.financialPeriodSettings.findUnique({ where: { branchId: branch.id } }),
        tx.branch.findUnique({ where: { id: branch.id }, select: { id: true, timezone: true, isActive: true } }),
      ]);
      if (settings?.mode !== 'AUTO_DAILY' || !currentBranch?.isActive || !settings.autoDailyEffectiveFrom) {
        return { opened: 0, closed: 0, skipped: 1 };
      }

      const now = requestedNow ?? new Date();
      const today = localClock(currentBranch.timezone, now).date;
      const activationDate = settings.autoDailyEffectiveFrom.toISOString().slice(0, 10);
      if (today < activationDate) return { opened: 0, closed: 0, skipped: 1 };

      let opened = 0;
      let closed = 0;
      let skipped = 0;
      // Catch up every missing date after downtime. Each date is independently
      // idempotent under the branch lock and the database branch/date uniqueness key.
      for (let date = activationDate; date <= today; date = addDays(date, 1)) {
        const dbDate = toDbDate(date);
        const isToday = date === today;
        const existing = await tx.financialPeriod.findFirst({
          where: { branchId: branch.id, startsOn: { lte: dbDate }, endsOn: { gte: dbDate } },
          orderBy: { startsOn: 'desc' },
        });

        if (existing) {
          const exactDaily = existing.startsOn.toISOString().slice(0, 10) === date &&
            existing.endsOn.toISOString().slice(0, 10) === date && existing.isAutomated;
          if (!isToday && exactDaily && existing.status === 'OPEN' && existing.reopenedAt === null) {
            const boundary = localMidnightInstant(addDays(date, 1), currentBranch.timezone);
            await tx.financialPeriod.update({
              where: { id: existing.id },
              data: {
                status: 'CLOSED',
                closedAt: boundary,
                closeReason: 'Automatic close at the branch-local calendar day boundary.',
              },
            });
            await this.audit.record({
              action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entity: 'financial_period',
              entityId: existing.id, branchId: branch.id,
              data: { date, timezone: currentBranch.timezone, source: 'AUTO_DAILY_CALENDAR_BOUNDARY', reconciled: boundary.getTime() < now.getTime() },
            }, tx);
            closed += 1;
          } else {
            skipped += 1;
          }
          continue;
        }

        const period = await tx.financialPeriod.create({
          data: {
            branchId: branch.id,
            name: `Daily ${date}`,
            startsOn: dbDate,
            endsOn: dbDate,
            isAutomated: true,
            ...(!isToday ? {
              status: 'CLOSED',
              closedAt: localMidnightInstant(addDays(date, 1), currentBranch.timezone),
              closeReason: 'Automatic close at the branch-local calendar day boundary.',
            } : {}),
          },
        });
        await this.audit.record({
          action: 'FINANCIAL_PERIOD_AUTO_OPENED', entity: 'financial_period',
          entityId: period.id, branchId: branch.id,
          data: { date, timezone: currentBranch.timezone, source: 'AUTO_DAILY_CALENDAR_BOUNDARY', reconciled: !isToday },
        }, tx);
        opened += 1;
        if (!isToday) {
          await this.audit.record({
            action: 'FINANCIAL_PERIOD_AUTO_CLOSED', entity: 'financial_period',
            entityId: period.id, branchId: branch.id,
            data: { date, timezone: currentBranch.timezone, source: 'AUTO_DAILY_CALENDAR_BOUNDARY', reconciled: true },
          }, tx);
          closed += 1;
        }
      }
      return { opened, closed, skipped };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}

/** Convert a branch-local wall-clock midnight to an absolute instant, including DST. */
function localMidnightInstant(date: string, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day, 0, 0, 0);
  let guess = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }).formatToParts(new Date(guess)).map(part => [part.type, part.value]),
    );
    const represented = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second),
    );
    const delta = target - represented;
    if (delta === 0) break;
    guess += delta;
  }
  return new Date(guess);
}
