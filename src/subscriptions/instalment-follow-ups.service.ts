import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { addDays, todayIn } from '../common/dates';
import { moneyText } from '../common/money';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { daysLate, openInstalments, readInstalmentSettings } from './instalment-rules';

const SWEEP_MS = 60 * 60_000;

// SUB-INST-02: with the follow-up step on, an instalment late by the step's days opens one call follow-up on the
// member's file, at their home branch, once per instalment. The sweep runs every hour; a follow-up staff close stays
// closed, and a reschedule that replaces the instalment lets the new one open its own when it runs late.
@Injectable()
export class InstalmentFollowUpsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InstalmentFollowUpsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.databaseConfigured) return;
    const sweep = () => this.openDue().catch((error: Error) => this.logger.warn(`instalment follow-up sweep failed: ${error.message}`));
    void sweep();
    this.timer = setInterval(sweep, SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // Returns how many follow-ups it opened.
  async openDue(now: Date = new Date()): Promise<number> {
    const settings = await readInstalmentSettings(this.prisma);
    if (!settings.followUp) return 0;
    const branches = await this.prisma.branch.findMany({ select: { id: true, timezone: true } });
    if (branches.length === 0) return 0;
    const zones = new Map(branches.map((b) => [b.id, b.timezone]));
    const todayOf = (branchId: string) => todayIn(zones.get(branchId) ?? 'UTC', now);
    const latestToday = branches.map((b) => todayIn(b.timezone, now)).sort().at(-1)!;
    const { rows } = await openInstalments(this.prisma, {
      branchIds: branches.map((b) => b.id),
      dueTo: addDays(latestToday, -(settings.graceDays + settings.followUpDays)),
      today: todayOf,
    });
    const late = rows.filter((row) => daysLate(row.dueDate, todayOf(row.homeBranchId), settings.graceDays) >= settings.followUpDays);
    if (late.length === 0) return 0;

    const stored = await this.prisma.subscriptionInstalment.findMany({
      where: { OR: late.map((row) => ({ subscriptionId: row.subscriptionId, seq: row.seq })), followUp: { is: null } },
      select: { id: true, subscriptionId: true, seq: true, createdById: true, subscription: { select: { createdById: true } } },
    });
    const byKey = new Map(late.map((row) => [`${row.subscriptionId}:${row.seq}`, row]));
    const data: Prisma.MemberFollowUpCreateManyInput[] = [];
    for (const item of stored) {
      const row = byKey.get(`${item.subscriptionId}:${item.seq}`);
      // A follow-up names who opened it; the staff member who sold the instalments stands for the system here.
      const by = item.createdById ?? item.subscription.createdById;
      if (!row || !by) continue;
      const pastDue = daysLate(row.dueDate, todayOf(row.homeBranchId), 0);
      data.push({
        memberId: row.memberId,
        branchId: row.homeBranchId,
        dueAt: now,
        channel: 'CALL',
        note: `قسط رقم ${row.seq} من «${row.planName}» متأخر ${pastDue} يوماً عن موعده ${row.dueDate}، والمتبقي منه ${moneyText(row.remaining)} ${row.currency}.`,
        createdById: by,
        instalmentId: item.id,
      });
    }
    if (data.length === 0) return 0;
    const { count } = await this.prisma.memberFollowUp.createMany({ data, skipDuplicates: true });
    return count;
  }
}
