import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { addDays, daysBetween, fromDbDate, localMidnightUtc, todayIn, toDbDate } from '../common/dates';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { isNoShowCandidate, lapsedDates, NO_SHOW_LOOKBACK_DAYS, readStartSettings } from './start-rules';

const SWEEP_MS = 60 * 60_000;
const BATCH = 500;

// SUB-START-01: every hour, a subscription whose member did not come by the last allowed day gets its real dates by
// the policy its sale kept (the planned dates, or a start on the last allowed day), and,
// with the no-show step on, a member who has not come the step's days after the start gets one call follow-up,
// assigned to the seller. A follow-up staff close stays closed: the subscription remembers it opened one.
@Injectable()
export class SubscriptionStartService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SubscriptionStartService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.databaseConfigured) return;
    const sweep = () => this.sweep().catch((error: Error) => this.logger.warn(`subscription start sweep failed: ${error.message}`));
    void sweep();
    this.timer = setInterval(sweep, SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // Returns how many subscriptions started by themselves and how many follow-ups it opened.
  async sweep(now: Date = new Date()): Promise<{ started: number; followUps: number }> {
    const branches = await this.prisma.branch.findMany({ select: { id: true, timezone: true } });
    if (branches.length === 0) return { started: 0, followUps: 0 };
    const zones = new Map(branches.map((b) => [b.id, b.timezone]));
    const zoneOf = (branchId: string) => zones.get(branchId) ?? 'UTC';
    const latestToday = branches.map((b) => todayIn(b.timezone, now)).sort().at(-1)!;
    const started = await this.startWaiting(now, zoneOf, latestToday);
    const followUps = await this.openNoShows(now, zoneOf, latestToday);
    return { started, followUps };
  }

  // The day after the last allowed day, a waiting subscription gets its dates, even after the owner changes the policy:
  // each subscription keeps the policy it was sold with.
  private async startWaiting(now: Date, zoneOf: (branchId: string) => string, latestToday: string): Promise<number> {
    const rows = await this.prisma.subscription.findMany({
      where: { awaitingFirstVisit: true, status: { not: 'CANCELLED' }, firstVisitBy: { lt: toDbDate(latestToday) } },
      select: {
        id: true, memberId: true, runDays: true, plannedStartDate: true, firstVisitBy: true, firstVisitLapse: true,
        member: { select: { homeBranchId: true } },
      },
      take: BATCH,
    });
    let count = 0;
    for (const row of rows) {
      if (!row.firstVisitBy || !row.plannedStartDate || !row.runDays) continue;
      const lastDay = fromDbDate(row.firstVisitBy);
      // The member may still come on the last allowed day itself.
      if (lastDay >= todayIn(zoneOf(row.member.homeBranchId), now)) continue;
      const dates = lapsedDates(fromDbDate(row.plannedStartDate), lastDay, row.runDays, row.firstVisitLapse);
      await this.prisma.$transaction(async (tx) => {
        const done = await tx.subscription.updateMany({
          where: { id: row.id, awaitingFirstVisit: true },
          data: { awaitingFirstVisit: false, firstVisitBy: null, startDate: toDbDate(dates.startDate), endDate: toDbDate(dates.endDate) },
        });
        if (done.count !== 1) return;
        count += 1;
        await this.audit.record({
          action: 'SUBSCRIPTION_AUTO_STARTED',
          entity: 'subscription',
          entityId: row.id,
          actorUserId: null,
          actorRoles: [],
          branchId: row.member.homeBranchId,
          data: { memberId: row.memberId, startDate: dates.startDate, endDate: dates.endDate, lapse: row.firstVisitLapse },
        }, tx);
      });
    }
    return count;
  }

  private async openNoShows(now: Date, zoneOf: (branchId: string) => string, latestToday: string): Promise<number> {
    const settings = await readStartSettings(this.prisma);
    if (!settings.noShow) return 0;
    const rows = await this.prisma.subscription.findMany({
      where: {
        status: 'ACTIVE',
        awaitingFirstVisit: false,
        noShowFollowUpAt: null,
        startDate: { gte: toDbDate(addDays(latestToday, -(settings.noShowDays + NO_SHOW_LOOKBACK_DAYS + 1))), lte: toDbDate(addDays(latestToday, -settings.noShowDays)) },
        member: { status: 'ACTIVE' },
      },
      select: {
        id: true, memberId: true, startDate: true, sellerId: true, createdById: true,
        member: { select: { homeBranchId: true } },
        plan: { select: { name: true } },
      },
      take: BATCH,
    });
    const due = rows.filter((row) => isNoShowCandidate(fromDbDate(row.startDate), todayIn(zoneOf(row.member.homeBranchId), now), settings.noShowDays));
    if (due.length === 0) return 0;
    const visits = await this.prisma.accessDecision.findMany({
      where: { memberId: { in: due.map((row) => row.memberId) }, result: 'ALLOWED', decidedAt: { gte: addDaysUtc(now, -(settings.noShowDays + NO_SHOW_LOOKBACK_DAYS + 2)) } },
      select: { memberId: true, decidedAt: true },
    });
    const data: Prisma.MemberFollowUpCreateManyInput[] = [];
    const marked: string[] = [];
    for (const row of due) {
      const start = fromDbDate(row.startDate);
      const from = localMidnightUtc(start, zoneOf(row.member.homeBranchId));
      if (visits.some((v) => v.memberId === row.memberId && v.decidedAt >= from)) {
        // The member came: nothing to follow up, and the subscription is not looked at again.
        marked.push(row.id);
        continue;
      }
      // A follow-up names who opened it; the seller stands for the system here.
      const by = row.sellerId ?? row.createdById;
      if (!by) continue;
      const days = daysBetween(start, todayIn(zoneOf(row.member.homeBranchId), now));
      data.push({
        memberId: row.memberId,
        branchId: row.member.homeBranchId,
        dueAt: now,
        channel: 'CALL',
        note: `لم يحضر العضو منذ بدأ اشتراكه «${row.plan.name}» في ${start}، أي منذ ${days} يوماً.`,
        assignedToId: row.sellerId,
        createdById: by,
      });
      marked.push(row.id);
    }
    if (marked.length === 0) return 0;
    return this.prisma.$transaction(async (tx) => {
      const { count } = data.length > 0 ? await tx.memberFollowUp.createMany({ data }) : { count: 0 };
      await tx.subscription.updateMany({ where: { id: { in: marked }, noShowFollowUpAt: null }, data: { noShowFollowUpAt: now } });
      return count;
    });
  }
}

function addDaysUtc(at: Date, days: number): Date {
  return new Date(at.getTime() + days * 86_400_000);
}
