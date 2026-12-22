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
      let blockedByExistingManualPeriod = false;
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
          blockedByExistingManualPeriod = true;
          date = addDays(date, 1);
          continue;
        }
        if (isExactDaily) {
          if (existing?.isAutomated !== true) {
            blockedByExistingManualPeriod = true;
            date = addDays(date, 1);
            continue;
          }
          if (existing.status === 'OPEN' && existing.reopenedAt === null && date < today) {
            const boundary = localMidnightUtc(addDays(date, 1), currentBranch.timezone);
            await tx.financialPeriod.update({
              where: { id: existing.id },
              data: {
                status: 'CLOSED',
                closedAt: boundary,
                closeReason: 'Automatic close at the next branch-local financial day boundary.',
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
                closeReason: 'Automatic close during downtime recovery at the next branch-local financial day boundary.',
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

      // Monthly financial periods are a separate calendar layer. The current
      // local month is OPEN from its first day; elapsed months are closed at
      // the next local month boundary. No operating-calendar data is consulted.
      const activationMonth = `${activation.slice(0, 7)}-01`;
      const currentMonth = `${today.slice(0, 7)}-01`;
      // A later month must not be closed while an earlier elapsed month is incomplete.
      // Keep creating the current OPEN month, but stop closing subsequent past months.
      let blockedByIncompletePriorMonth = false;
      for (let monthStart = activationMonth; monthStart <= currentMonth;) {
        const [monthYear, monthNumber] = monthStart.split('-').map(Number);
        const nextMonthStart = new Date(Date.UTC(monthYear, monthNumber, 1)).toISOString().slice(0, 10);
        const monthEnd = addDays(nextMonthStart, -1);
        const isPastMonth = monthStart < currentMonth;
        const monthBoundary = isPastMonth ? localMidnightUtc(nextMonthStart, currentBranch.timezone) : null;
        const existingMonth = await tx.financialMonthPeriod.findUnique({
          where: { branchId_year_month: { branchId: branch.id, year: monthYear, month: monthNumber } },
        });
        if (isPastMonth) {
          // Never mark a monthly financial period CLOSED while any financial
          // date from activation through month-end is missing, duplicated,
          // manual, multi-day, or not itself CLOSED.
          const expectedStart = monthStart < activation ? activation : monthStart;
          const dailyPeriods = await tx.financialPeriod.findMany({
            where: {
              branchId: branch.id,
              startsOn: { lte: toDbDate(monthEnd) },
              endsOn: { gte: toDbDate(expectedStart) },
            },
            select: { startsOn: true, endsOn: true, status: true, isAutomated: true },
          });
          const expectedDates: string[] = [];
          for (let expectedDate = expectedStart; expectedDate <= monthEnd; expectedDate = addDays(expectedDate, 1)) {
            expectedDates.push(expectedDate);
          }
          const completeDailyCoverage = expectedDates.every(expectedDate => {
            const matches = dailyPeriods.filter(period =>
              period.startsOn.toISOString().slice(0, 10) === expectedDate &&
              period.endsOn.toISOString().slice(0, 10) === expectedDate,
            );
            return matches.length === 1 && matches[0].isAutomated && matches[0].status === 'CLOSED';
          }) && dailyPeriods.every(period =>
            period.startsOn.toISOString().slice(0, 10) === period.endsOn.toISOString().slice(0, 10) &&
            period.isAutomated && period.status === 'CLOSED',
          );
          if (!completeDailyCoverage) {
            blockedByIncompletePriorMonth = true;
            monthStart = nextMonthStart;
            continue;
          }
          if (blockedByIncompletePriorMonth) {
            monthStart = nextMonthStart;
            continue;
          }
        }
        if (!existingMonth) {
          const monthPeriod = await tx.financialMonthPeriod.create({
            data: {
              branchId: branch.id,
              year: monthYear,
              month: monthNumber,
              startsOn: toDbDate(monthStart),
              endsOn: toDbDate(monthEnd),
              // The activation month is partial: record when automation actually began, not the first day of that month.
              openedAt: localMidnightUtc(monthStart < activation ? activation : monthStart, currentBranch.timezone),
              status: isPastMonth ? 'CLOSED' : 'OPEN',
              ...(monthBoundary ? { closedAt: monthBoundary } : {}),
              source: 'AUTO_MONTH_BOUNDARY',
            },
          });
          await this.audit.record({
            action: isPastMonth ? 'FINANCIAL_MONTH_PERIOD_AUTO_CLOSED' : 'FINANCIAL_MONTH_PERIOD_AUTO_OPENED',
            entity: 'financial_month_period',
            entityId: monthPeriod.id,
            branchId: branch.id,
            data: {
              year: monthYear,
              month: monthNumber,
              timezone: currentBranch.timezone,
              source: 'AUTO_MONTH_BOUNDARY',
              reconciled: isPastMonth,
              ...(monthBoundary ? { boundaryAt: monthBoundary.toISOString() } : {}),
            },
          }, tx);
        } else if (isPastMonth && existingMonth.status === 'OPEN') {
          await tx.financialMonthPeriod.update({
            where: { id: existingMonth.id },
            data: { status: 'CLOSED', closedAt: monthBoundary },
          });
          await this.audit.record({
            action: 'FINANCIAL_MONTH_PERIOD_AUTO_CLOSED',
            entity: 'financial_month_period',
            entityId: existingMonth.id,
            branchId: branch.id,
            data: {
              year: monthYear,
              month: monthNumber,
              timezone: currentBranch.timezone,
              source: 'AUTO_MONTH_BOUNDARY',
              reconciled: monthBoundary!.getTime() < now.getTime(),
              boundaryAt: monthBoundary!.toISOString(),
            },
          }, tx);
        }
        monthStart = nextMonthStart;
      }

      return { opened, closed, skipped: blockedByExistingManualPeriod };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
