import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { todayIn, toDbDate } from '../common/dates';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { expireMemberPoints, lockMemberPoints } from './points';

const SWEEP_MS = 60 * 60_000;
const BATCH = 500;

// SUB-POINTS-01: points end the day after their last day. Every hour this ends them for each member whose home branch
// has reached that day (one EXPIRE line per member). Swapping or taking away points ends the due ones first too, so
// a member never spends points that have already ended between two sweeps.
@Injectable()
export class MemberPointsExpiryService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MemberPointsExpiryService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.databaseConfigured) return;
    const sweep = () => this.expireDue().catch((error: Error) => this.logger.warn(`points expiry sweep failed: ${error.message}`));
    void sweep();
    this.timer = setInterval(sweep, SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // Returns how many points it ended.
  async expireDue(now: Date = new Date()): Promise<number> {
    const branches = await this.prisma.branch.findMany({ select: { id: true, timezone: true } });
    if (branches.length === 0) return 0;
    const latestToday = branches.map((b) => todayIn(b.timezone, now)).sort().at(-1)!;
    const due = await this.prisma.memberPointEntry.findMany({
      where: { remaining: { gt: 0 }, expiresOn: { lte: toDbDate(latestToday) } },
      distinct: ['memberId'],
      take: BATCH,
      select: { member: { select: { id: true, homeBranchId: true, homeBranch: { select: { timezone: true } } } } },
    });
    let ended = 0;
    for (const { member } of due) {
      const today = todayIn(member.homeBranch.timezone, now);
      ended += await this.prisma.$transaction(async (tx) => {
        await lockMemberPoints(tx, member.id);
        return expireMemberPoints(tx, member.id, member.homeBranchId, today);
      });
    }
    return ended;
  }
}
