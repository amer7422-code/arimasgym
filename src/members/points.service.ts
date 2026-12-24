import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, todayIn, toDbDate } from '../common/dates';
import { OutboxService } from '../events/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import type { MemberPointsAdjustDto, MemberPointsRedeemDto } from './members.dto';
import type { MemberPointsResponse } from './members.response';
import { daysFor, earnPoints, expireMemberPoints, lockMemberPoints, readPointsSettings, spendPoints } from './points';

// SUB-POINTS-01: a member's points on their file: the balance, the last changes, and the two acts on them. Swapping
// points for free days (member.points.redeem) extends the member's current subscription as the invite reward does;
// a change by hand (member.points.adjust) needs a reason and never takes the balance below 0. Both are refused while
// the rewards section is off, and both are the owner's alone until they are granted in Roles.

const HISTORY = 50;

type Db = Prisma.TransactionClient | PrismaService;

@Injectable()
export class MemberPointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  private async member(db: Db, staff: StaffContext, id: string) {
    const member = await db.member.findUnique({
      where: { id },
      select: { id: true, homeBranchId: true, pointsBalance: true, homeBranch: { select: { timezone: true } } },
    });
    if (!member || !canAccessBranch(staff, member.homeBranchId)) throw new NotFoundException();
    return member;
  }

  async view(staff: StaffContext, id: string, db: Db = this.prisma): Promise<MemberPointsResponse> {
    const member = await this.member(db, staff, id);
    const settings = await readPointsSettings(db);
    const today = todayIn(member.homeBranch.timezone);
    const [entries, next, rates] = await Promise.all([
      db.memberPointEntry.findMany({
        where: { memberId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: HISTORY,
        select: { id: true, kind: true, points: true, earnedOn: true, expiresOn: true, reason: true, subscriptionId: true, createdAt: true },
      }),
      db.memberPointEntry.findFirst({
        where: { memberId: id, remaining: { gt: 0 }, expiresOn: { gt: toDbDate(today) } },
        orderBy: [{ expiresOn: 'asc' }],
        select: { expiresOn: true },
      }),
      db.pointDiscountRate.findMany({ where: { isActive: true }, orderBy: { currency: 'asc' }, select: { currency: true, amount: true, points: true } }),
    ]);
    let nextExpiry: MemberPointsResponse['nextExpiry'] = null;
    if (next?.expiresOn) {
      const on = fromDbDate(next.expiresOn);
      const sum = await db.memberPointEntry.aggregate({
        where: { memberId: id, remaining: { gt: 0 }, expiresOn: toDbDate(on) },
        _sum: { remaining: true },
      });
      nextExpiry = { points: sum._sum.remaining ?? 0, on };
    }
    return {
      enabled: settings.enabled,
      balance: member.pointsBalance,
      pointsPerFreeDay: settings.perFreeDay,
      expiryDays: settings.expiryDays,
      freeDaysAvailable: daysFor(member.pointsBalance, settings.perFreeDay),
      nextExpiry,
      canRedeem: hasPermission(staff, 'member.points.redeem', member.homeBranchId),
      canAdjust: hasPermission(staff, 'member.points.adjust', member.homeBranchId),
      discountRates: rates.map((r) => ({ currency: r.currency, amount: r.amount.toFixed(2), points: r.points })),
      entries: entries.map((e) => ({
        id: e.id,
        kind: e.kind as MemberPointsResponse['entries'][number]['kind'],
        points: e.points,
        earnedOn: fromDbDate(e.earnedOn),
        expiresOn: e.expiresOn ? fromDbDate(e.expiresOn) : null,
        reason: e.reason,
        subscriptionId: e.subscriptionId,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  async redeem(staff: StaffContext, id: string, dto: MemberPointsRedeemDto): Promise<MemberPointsResponse> {
    return this.prisma.$transaction(async (tx) => {
      const member = await this.member(tx, staff, id);
      if (!hasPermission(staff, 'member.points.redeem', member.homeBranchId)) throw new ForbiddenException('Missing permission member.points.redeem');
      const settings = await readPointsSettings(tx);
      if (!settings.enabled) throw new ConflictException('Rewards and points are off in the subscription settings');
      const today = todayIn(member.homeBranch.timezone);
      await lockMemberPoints(tx, id);
      await expireMemberPoints(tx, id, member.homeBranchId, today);
      const balance = (await tx.member.findUniqueOrThrow({ where: { id }, select: { pointsBalance: true } })).pointsBalance;
      const cost = dto.days * settings.perFreeDay;
      if (cost > balance) throw new ConflictException(`Not enough points: ${dto.days} free days need ${cost} points and the member has ${balance}`);
      // The latest subscription that runs today or later, as for the invite reward, so a renewal after it never
      // overlaps the extended dates. It has to be running: not frozen, stopped or waiting for its first visit.
      const target = await tx.subscription.findFirst({
        where: { memberId: id, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) } },
        orderBy: [{ endDate: 'desc' }, { id: 'asc' }],
        select: { id: true, status: true, endDate: true, awaitingFirstVisit: true },
      });
      if (!target) throw new ConflictException('The member has no current subscription to add the free days to');
      if (target.status !== 'ACTIVE') throw new ConflictException(`The member's current subscription is ${target.status.toLowerCase()}`);
      if (target.awaitingFirstVisit) throw new ConflictException("The member's subscription waits for its first visit");
      const previousEndDate = fromDbDate(target.endDate);
      const endDate = addDays(previousEndDate, dto.days);
      await tx.subscription.update({ where: { id: target.id }, data: { endDate: toDbDate(endDate) } });
      await spendPoints(tx, {
        memberId: id, branchId: member.homeBranchId, kind: 'REDEEM', points: cost, today,
        subscriptionId: target.id, reason: String(dto.days), createdById: staff.userId,
      });
      await this.audit.record({
        action: 'MEMBER_POINTS_REDEEMED', entity: 'subscription', entityId: target.id, branchId: member.homeBranchId,
        data: { memberId: id, days: dto.days, points: cost, previousEndDate, endDate },
      }, tx);
      await this.outbox.append(tx, {
        eventType: 'membership.points.redeemed', aggregateType: 'subscription', aggregateId: target.id,
        branchId: member.homeBranchId,
        payload: { subscriptionId: target.id, memberId: id, days: dto.days, points: cost, previousEndDate, endDate },
      });
      return this.view(staff, id, tx);
    });
  }

  async adjust(staff: StaffContext, id: string, dto: MemberPointsAdjustDto): Promise<MemberPointsResponse> {
    const reason = dto.reason.trim();
    if (reason.length < 3) throw new BadRequestException('Write the reason for the change, at least 3 letters');
    if (dto.points === 0) throw new BadRequestException('The change must add or take away at least one point');
    return this.prisma.$transaction(async (tx) => {
      const member = await this.member(tx, staff, id);
      if (!hasPermission(staff, 'member.points.adjust', member.homeBranchId)) throw new ForbiddenException('Missing permission member.points.adjust');
      const settings = await readPointsSettings(tx);
      if (!settings.enabled) throw new ConflictException('Rewards and points are off in the subscription settings');
      const today = todayIn(member.homeBranch.timezone);
      await lockMemberPoints(tx, id);
      await expireMemberPoints(tx, id, member.homeBranchId, today);
      const before = (await tx.member.findUniqueOrThrow({ where: { id }, select: { pointsBalance: true } })).pointsBalance;
      if (dto.points > 0) {
        await earnPoints(tx, {
          memberId: id, branchId: member.homeBranchId, kind: 'ADJUST', points: dto.points, earnedOn: today,
          expiryDays: settings.expiryDays, reason, createdById: staff.userId,
        });
      } else {
        if (-dto.points > before) throw new ConflictException(`The member has ${before} points, so at most ${before} can be taken away`);
        await spendPoints(tx, {
          memberId: id, branchId: member.homeBranchId, kind: 'ADJUST', points: -dto.points, today, reason, createdById: staff.userId,
        });
      }
      await this.audit.record({
        action: 'MEMBER_POINTS_ADJUSTED', entity: 'member', entityId: id, branchId: member.homeBranchId,
        data: { points: dto.points, reason, before, after: before + dto.points },
      }, tx);
      return this.view(staff, id, tx);
    });
  }
}
