import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type ServiceKind } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, fromDbDate, todayIn, toDbDate } from '../common/dates';
import { evaluateServiceUse, type EntitlementDenial } from '../entitlements/evaluate';
import { PrismaService } from '../prisma/prisma.service';
import { subscriptionState, type SubscriptionState } from '../subscriptions/state';
import type { RecordServiceUseDto, ReverseServiceUseDto } from './services.dto';
import { ServicesService } from './services.service';

// SRV-01 (PKG-02 §5.6a): using a service included in a subscription. The desk records a use (service.redeem), which
// takes one unit from the balance copied at sale; a manager reverses a wrong use once with a reason (service.reverse,
// D9). A use is allowed only while the subscription is valid today, not frozen, covers the branch and has entry
// sessions left (D8, D13). No money moves: the service is part of the package price, and unused units lapse when the
// subscription ends or is cancelled (D10). Subscription writes are serialized per member (the members row lock), so a
// use cannot slip past a concurrent cancel or freeze.

export type ServiceUseDenial = EntitlementDenial | 'SERVICE_OTHER_BRANCH' | 'NO_UNITS_LEFT';

export interface ServiceUseResponse {
  id: string;
  subscriptionId: string;
  serviceId: string;
  serviceName: string;
  branchId: string;
  usedAt: string;
  recordedById: string;
  recordedByName: string | null;
  note: string | null;
  reversedAt: string | null;
  reversedByName: string | null;
  reversalReason: string | null;
}

export interface MemberServiceBalancesResponse {
  memberId: string;
  branchId: string;
  enabled: boolean;
  // Whether the reader may record or reverse a use at this branch, and whether the owner shows the button.
  can: { redeem: boolean; reverse: boolean };
  redeemOnProfile: boolean;
  useNoteRequired: boolean;
  subscriptions: {
    subscriptionId: string;
    planName: string;
    state: SubscriptionState;
    startDate: string;
    endDate: string;
    services: {
      serviceId: string;
      name: string;
      kind: ServiceKind;
      total: number;
      used: number;
      // SRV-02: held by upcoming bookings.
      reserved: number;
      remaining: number;
      // Null when it can be used here today; otherwise why not.
      blockedReason: ServiceUseDenial | null;
    }[];
  }[];
  recentUses: ServiceUseResponse[];
}

type UseRow = Prisma.ServiceUseGetPayload<{ include: { service: { select: { name: true } } } }>;

@Injectable()
export class ServiceUsesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly services: ServicesService,
  ) {}

  private async names(db: Prisma.TransactionClient | PrismaService, ids: (string | null)[]): Promise<Map<string, string | null>> {
    const unique = [...new Set(ids.filter((id): id is string => id !== null))];
    if (unique.length === 0) return new Map();
    const users = await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true } });
    return new Map(users.map((u) => [u.id, u.fullName]));
  }

  private useView(row: UseRow, names: Map<string, string | null>): ServiceUseResponse {
    return {
      id: row.id,
      subscriptionId: row.subscriptionId,
      serviceId: row.serviceId,
      serviceName: row.service.name,
      branchId: row.branchId,
      usedAt: row.usedAt.toISOString(),
      recordedById: row.recordedById,
      recordedByName: names.get(row.recordedById) ?? null,
      note: row.note,
      reversedAt: row.reversedAt?.toISOString() ?? null,
      reversedByName: row.reversedById ? names.get(row.reversedById) ?? null : null,
      reversalReason: row.reversalReason,
    };
  }

  private async lockMember(tx: Prisma.TransactionClient, memberId: string): Promise<void> {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`);
  }

  // The member's current and coming subscriptions with their included services, and the last uses.
  async memberBalances(actor: StaffContext, memberId: string, branchId: string): Promise<MemberServiceBalancesResponse> {
    assertBranch(actor, branchId);
    const [member, branch, settings] = await Promise.all([
      this.prisma.member.findUnique({ where: { id: memberId }, select: { id: true, homeBranchId: true } }),
      this.prisma.branch.findUnique({ where: { id: branchId }, select: { timezone: true } }),
      this.services.settings(),
    ]);
    if (!member || !canAccessBranch(actor, member.homeBranchId)) throw new NotFoundException('Member not found');
    if (!branch) throw new NotFoundException('Branch not found');
    const today = todayIn(branch.timezone);
    const subs = await this.prisma.subscription.findMany({
      where: { memberId, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) }, serviceBalances: { some: {} } },
      include: { plan: { select: { name: true } }, serviceBalances: { include: { service: { select: { name: true, kind: true, branchId: true } } } } },
      orderBy: { startDate: 'asc' },
    });
    const uses = await this.prisma.serviceUse.findMany({
      where: { subscription: { memberId }, usedAt: { gte: new Date(`${addDays(today, -365)}T00:00:00Z`) } },
      include: { service: { select: { name: true } } },
      orderBy: { usedAt: 'desc' },
      take: 30,
    });
    const names = await this.names(this.prisma, uses.flatMap((u) => [u.recordedById, u.reversedById]));
    return {
      memberId,
      branchId,
      enabled: settings.enabled,
      can: { redeem: hasPermission(actor, 'service.redeem', branchId), reverse: hasPermission(actor, 'service.reverse', branchId) },
      redeemOnProfile: settings.layout.buttons.redeemOnProfile === 'SHOWN',
      useNoteRequired: settings.layout.rules.useNoteRequired,
      subscriptions: subs.map((s) => {
        const decision = evaluateServiceUse(s, { today, branchId });
        return {
          subscriptionId: s.id,
          planName: s.plan.name,
          state: subscriptionState(s, today),
          startDate: fromDbDate(s.startDate),
          endDate: fromDbDate(s.endDate),
          services: s.serviceBalances
            .map((b) => {
              const remaining = b.total - b.used - b.reserved;
              const blockedReason: ServiceUseDenial | null = !decision.granted
                ? decision.reason
                : b.service.branchId !== null && b.service.branchId !== branchId
                  ? 'SERVICE_OTHER_BRANCH'
                  : remaining <= 0 ? 'NO_UNITS_LEFT' : null;
              return { serviceId: b.serviceId, name: b.service.name, kind: b.service.kind, total: b.total, used: b.used, reserved: b.reserved, remaining, blockedReason };
            })
            .sort((a, b) => a.name.localeCompare(b.name)),
        };
      }),
      recentUses: uses.map((u) => this.useView(u, names)),
    };
  }

  async record(actor: StaffContext, subscriptionId: string, dto: RecordServiceUseDto): Promise<ServiceUseResponse & { remaining: number }> {
    assertBranch(actor, dto.branchId);
    const first = await this.prisma.subscription.findUnique({ where: { id: subscriptionId }, select: { memberId: true, member: { select: { homeBranchId: true } } } });
    if (!first || !canAccessBranch(actor, first.member.homeBranchId)) throw new NotFoundException('Subscription not found');
    return this.prisma.$transaction(async (tx) => {
      const layout = await this.services.assertEnabled(tx);
      const note = dto.note?.trim() || null;
      if (layout.rules.useNoteRequired && !note) throw new BadRequestException('A note is required when recording a use');
      await this.lockMember(tx, first.memberId);
      const [sub, branch, balance] = await Promise.all([
        tx.subscription.findUnique({ where: { id: subscriptionId } }),
        tx.branch.findUnique({ where: { id: dto.branchId }, select: { timezone: true, isActive: true } }),
        tx.subscriptionServiceBalance.findUnique({ where: { subscriptionId_serviceId: { subscriptionId, serviceId: dto.serviceId } }, include: { service: { select: { name: true, branchId: true, kind: true, freezeDays: true } } } }),
      ]);
      if (!sub) throw new NotFoundException('Subscription not found');
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      if (!balance) throw new BadRequestException('This service is not included in the subscription');
      // A branch service is used only at its branch (PKG-02 §4.4).
      if (balance.service.branchId !== null && balance.service.branchId !== dto.branchId) throw new ConflictException('SERVICE_OTHER_BRANCH: this service is used only at its own branch');
      const decision = evaluateServiceUse(sub, { today: todayIn(branch.timezone), branchId: dto.branchId });
      if (!decision.granted) throw new ConflictException(`${decision.reason}: the subscription cannot use services here today`);
      // SRV-02: units held by upcoming bookings are not free to use.
      const taken = await tx.$executeRaw`
        UPDATE "subscription_service_balances" SET "used" = "used" + 1
        WHERE "subscription_id" = ${subscriptionId}::uuid AND "service_id" = ${dto.serviceId}::uuid AND "used" + "reserved" < "total"`;
      if (taken === 0) throw new ConflictException('NO_UNITS_LEFT: no uses of this service are left');
      // SRV-03 (owner decision 4): an included freeze-days unit adds its days to the subscription's freeze allowance.
      const freezeDaysAdded = balance.service.kind === 'FREEZE_DAYS' && balance.service.freezeDays ? balance.service.freezeDays : null;
      if (freezeDaysAdded) await tx.subscription.update({ where: { id: subscriptionId }, data: { maxFreezeDays: { increment: freezeDaysAdded } } });
      const use = await tx.serviceUse.create({
        data: { subscriptionId, serviceId: dto.serviceId, branchId: dto.branchId, recordedById: actor.userId, note, freezeDaysAdded },
        include: { service: { select: { name: true } } },
      });
      const after = await tx.subscriptionServiceBalance.findUniqueOrThrow({ where: { subscriptionId_serviceId: { subscriptionId, serviceId: dto.serviceId } } });
      await this.audit.record({
        action: 'SERVICE_USED', entity: 'service_use', entityId: use.id, branchId: dto.branchId,
        data: { subscriptionId, memberId: sub.memberId, serviceId: dto.serviceId, remaining: after.total - after.used - after.reserved, note, freezeDaysAdded },
      }, tx);
      const names = await this.names(tx, [actor.userId]);
      return { ...this.useView(use, names), remaining: after.total - after.used - after.reserved };
    });
  }

  async reverse(actor: StaffContext, useId: string, dto: ReverseServiceUseDto): Promise<ServiceUseResponse & { remaining: number }> {
    const first = await this.prisma.serviceUse.findUnique({ where: { id: useId }, select: { branchId: true, subscription: { select: { memberId: true } } } });
    if (!first) throw new NotFoundException('Use not found');
    // The use's branch decides (PKG-02 §5.6a).
    assertBranch(actor, first.branchId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, first.subscription.memberId);
      const use = await tx.serviceUse.findUniqueOrThrow({ where: { id: useId } });
      if (use.reversedAt) throw new ConflictException('This use was already reversed');
      // SRV-02: a use that came from a booking stays; the booking's own record says what happened.
      if (use.bookingId) throw new ConflictException('BOOKING_USE: this use came from a booking and cannot be reversed');
      // SRV-03: freeze days a use added go back too, unless the member has already frozen into them.
      if (use.freezeDaysAdded) {
        const taken = await tx.$executeRaw`
          UPDATE "subscriptions" SET "max_freeze_days" = "max_freeze_days" - ${use.freezeDaysAdded}
          WHERE "id" = ${use.subscriptionId}::uuid AND "max_freeze_days" - ${use.freezeDaysAdded} >= "frozen_days_used"`;
        if (taken === 0) throw new ConflictException('FREEZE_DAYS_USED: the member has already used these freeze days');
      }
      const given = await tx.subscriptionServiceBalance.updateMany({
        where: { subscriptionId: use.subscriptionId, serviceId: use.serviceId, used: { gt: 0 } },
        data: { used: { decrement: 1 } },
      });
      if (given.count === 0) throw new ConflictException('Nothing to give back on this balance');
      const row = await tx.serviceUse.update({
        where: { id: useId },
        data: { reversedAt: new Date(), reversedById: actor.userId, reversalReason: dto.reason },
        include: { service: { select: { name: true } } },
      });
      const after = await tx.subscriptionServiceBalance.findUniqueOrThrow({ where: { subscriptionId_serviceId: { subscriptionId: use.subscriptionId, serviceId: use.serviceId } } });
      await this.audit.record({
        action: 'SERVICE_USE_REVERSED', entity: 'service_use', entityId: useId, branchId: use.branchId,
        data: { subscriptionId: use.subscriptionId, memberId: first.subscription.memberId, serviceId: use.serviceId, reason: dto.reason, remaining: after.total - after.used - after.reserved },
      }, tx);
      const names = await this.names(tx, [row.recordedById, row.reversedById]);
      return { ...this.useView(row, names), remaining: after.total - after.used - after.reserved };
    });
  }
}
