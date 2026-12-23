import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, daysBetween, fromDbDate, todayIn } from '../common/dates';
import { fmt, toMoney } from '../common/money';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { staffAtBranch } from './sale-rules';
import { subscriptionState } from './state';
import { listPriceAt, SubscriptionsService } from './subscriptions.service';
import type {
  ChangeDirection, ChangeQuoteResponse, ChangeRuleBreak, ChangeRulesResponse, SubscriptionChangeResponse,
} from './subscriptions.response';
import type { ChangeSubscriptionDto } from './subscriptions.dto';

// SUB-CHANGE-01: Subscription settings → 4. Upgrade and change between packages (owner approved on 2026-12-23).
// A change closes the current subscription (status CANCELLED; its sale and payments stay as they were) and sells a new
// one on the other package, its price lowered by the credit for the unused part of the current one. An upgrade goes to
// a package of the same or a higher price, a downgrade to a lower one; each is off until the owner turns it on.
// A change fee is charged to the member's account (Dr receivables, Cr membership revenue). A downgrade credit above
// the new price is forfeited, or credited to the member's account when the settings say so.
// subscription.change.override passes the time-window, change-count and package-stage rules with a written reason.

type Db = Prisma.TransactionClient | PrismaService;
type Tx = Prisma.TransactionClient;

const TX = { timeout: 20_000, maxWait: 10_000 } as const;
const ZERO = new Prisma.Decimal(0);

export async function readChangeSettings(db: Db) {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      changeUpgradeEnabled: true, changeDowngradeEnabled: true, changeCreditMode: true, changeTransferredCredit: true,
      changeStartMode: true, changeFee: true, changeDowngradeExcess: true, changeMaxCount: true, changeWindowEnabled: true,
      changeUpgradeDays: true, changeDowngradeDays: true, changeStageTypeIds: true, changeReasonMode: true, changeReasons: true,
      changeCommission: true,
    },
  });
  const mode = s?.changeReasonMode;
  return {
    upgradeEnabled: s?.changeUpgradeEnabled ?? false,
    downgradeEnabled: s?.changeDowngradeEnabled ?? false,
    creditMode: (s?.changeCreditMode === 'LIST' || s?.changeCreditMode === 'NONE' ? s.changeCreditMode : 'PAID') as 'PAID' | 'LIST' | 'NONE',
    transferredCredit: (s?.changeTransferredCredit === 'ORIGINAL_PAID' ? 'ORIGINAL_PAID' : 'TRANSFER_FEE') as 'TRANSFER_FEE' | 'ORIGINAL_PAID',
    startMode: (s?.changeStartMode === 'KEEP_END' ? 'KEEP_END' : 'TODAY_FULL') as 'TODAY_FULL' | 'KEEP_END',
    fee: s?.changeFee ?? ZERO,
    excessToBalance: s?.changeDowngradeExcess === 'MEMBER_BALANCE',
    maxCount: s?.changeMaxCount ?? 0,
    windowEnabled: s?.changeWindowEnabled ?? false,
    upgradeDays: s?.changeUpgradeDays ?? 7,
    downgradeDays: s?.changeDowngradeDays ?? 7,
    stageTypeIds: s?.changeStageTypeIds ?? [],
    reasonMode: (mode === 'HIDDEN' || mode === 'REQUIRED' ? mode : 'OPTIONAL') as 'HIDDEN' | 'OPTIONAL' | 'REQUIRED',
    reasons: s?.changeReasons ?? [],
    commission: (s?.changeCommission === 'CHANGE_STAFF' ? 'CHANGE_STAFF' : 'ORIGINAL_SELLER') as 'ORIGINAL_SELLER' | 'CHANGE_STAFF',
  };
}

type Rules = Awaited<ReturnType<typeof readChangeSettings>>;

// The credit for the unused part: the base amount times the share of days left, or of entry sessions left when the
// package counts sessions and fewer of them are left. Pure, so the arithmetic is tested without the database.
export function changeCredit(input: {
  base: Prisma.Decimal;
  totalDays: number;
  remainingDays: number;
  totalSessions: number | null;
  remainingSessions: number | null;
}): Prisma.Decimal {
  if (input.base.lessThanOrEqualTo(0) || input.totalDays <= 0 || input.remainingDays <= 0) return ZERO;
  let share = new Prisma.Decimal(Math.min(input.remainingDays, input.totalDays)).dividedBy(input.totalDays);
  if (input.totalSessions !== null && input.totalSessions > 0 && input.remainingSessions !== null) {
    const sessions = new Prisma.Decimal(Math.max(0, Math.min(input.remainingSessions, input.totalSessions))).dividedBy(input.totalSessions);
    if (sessions.lessThan(share)) share = sessions;
  }
  return input.base.times(share).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
}

// An upgrade goes to the same or a higher list price, a downgrade to a lower one.
export function changeDirection(fromPrice: Prisma.Decimal, toPrice: Prisma.Decimal): ChangeDirection {
  return toPrice.greaterThanOrEqualTo(fromPrice) ? 'UPGRADE' : 'DOWNGRADE';
}

// Package types with upgrade stages: a change stays in the type, to a longer package for an upgrade and a shorter one
// for a downgrade. Packages of other types change freely.
export function breaksStage(input: {
  stageTypeIds: readonly string[];
  direction: ChangeDirection;
  from: { typeId: string | null; durationDays: number };
  to: { typeId: string | null; durationDays: number };
}): boolean {
  if (!input.from.typeId || !input.stageTypeIds.includes(input.from.typeId)) return false;
  if (input.to.typeId !== input.from.typeId) return true;
  return input.direction === 'UPGRADE' ? input.to.durationDays <= input.from.durationDays : input.to.durationDays >= input.from.durationDays;
}

interface Prepared {
  rules: Rules;
  direction: ChangeDirection;
  current: { id: string; memberId: string; planId: string; soldAtBranchId: string; sellerId: string | null; createdById: string | null; changeCount: number; currency: string };
  member: { id: string; memberNo: string; homeBranchId: string };
  toPlanId: string;
  listPrice: Prisma.Decimal;
  fullListPrice: Prisma.Decimal;
  credit: Prisma.Decimal;
  newPrice: Prisma.Decimal;
  fee: Prisma.Decimal;
  excess: Prisma.Decimal;
  currency: string;
  today: string;
  startDate: string;
  endDate: string;
  remainingDays: number;
  breaks: ChangeRuleBreak[];
  reason?: string;
}

@Injectable()
export class SubscriptionChangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly ledger: LedgerService,
    private readonly subs: SubscriptionsService,
  ) {}

  async rules(): Promise<ChangeRulesResponse> {
    const r = await readChangeSettings(this.prisma);
    return {
      upgradeEnabled: r.upgradeEnabled,
      downgradeEnabled: r.downgradeEnabled,
      reasonMode: r.reasonMode,
      reasons: r.reasons,
      startMode: r.startMode,
      fee: fmt(r.fee),
    };
  }

  // What the change would do, with the rules it breaks, and nothing written.
  async quote(staff: StaffContext, id: string, planId: string): Promise<ChangeQuoteResponse> {
    const owner = await this.ownerOf(staff, id);
    const p = await this.prepare(this.prisma, id, owner.timezone, planId, undefined, { checkReason: false });
    return this.quoteView(p, hasPermission(staff, 'subscription.change.override', owner.homeBranchId));
  }

  async change(staff: StaffContext, id: string, dto: ChangeSubscriptionDto): Promise<SubscriptionChangeResponse> {
    const owner = await this.ownerOf(staff, id);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${owner.memberId} AS uuid) FOR UPDATE`);
      const p = await this.prepare(tx, id, owner.timezone, dto.planId, dto.reason, { checkReason: true });
      const overrideReason = dto.overrideReason?.trim() || undefined;
      if (p.breaks.length > 0) {
        if (!hasPermission(staff, 'subscription.change.override', owner.homeBranchId)) throw new ConflictException(p.breaks[0].message);
        if (!overrideReason) throw new ConflictException(`${p.breaks[0].message}. Write an override reason to change anyway`);
      }
      const overridden = p.breaks.map((b) => b.rule);
      return this.apply(tx, staff, p, dto, overridden, overriddenReason(overridden, overrideReason));
    }, TX);
  }

  private quoteView(p: Prepared, canOverride: boolean): ChangeQuoteResponse {
    return {
      direction: p.direction,
      fromPlanId: p.current.planId,
      toPlanId: p.toPlanId,
      listPrice: fmt(p.listPrice),
      credit: fmt(p.credit),
      newPrice: fmt(p.newPrice),
      fee: fmt(p.fee),
      total: fmt(p.newPrice.plus(p.fee)),
      excess: fmt(p.excess),
      excessToBalance: p.rules.excessToBalance,
      currency: p.currency,
      startDate: p.startDate,
      endDate: p.endDate,
      remainingDays: p.remainingDays,
      breaks: p.breaks,
      canOverride,
    };
  }

  private async ownerOf(staff: StaffContext, id: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id },
      select: { memberId: true, member: { select: { homeBranchId: true, homeBranch: { select: { timezone: true } } } } },
    });
    if (!sub || !canAccessBranch(staff, sub.member.homeBranchId)) throw new NotFoundException();
    if (!hasPermission(staff, 'subscription.change', sub.member.homeBranchId)) throw new ForbiddenException('Changing a package needs subscription.change');
    return { memberId: sub.memberId, homeBranchId: sub.member.homeBranchId, timezone: sub.member.homeBranch.timezone };
  }

  // Every check and amount of a change, with nothing written.
  private async prepare(db: Db, id: string, tz: string, planId: string, rawReason: string | undefined, options: { checkReason: boolean }): Promise<Prepared> {
    const rules = await readChangeSettings(db);
    if (!rules.upgradeEnabled && !rules.downgradeEnabled) throw new ConflictException('Package changes are turned off in the subscription settings');
    const reason = rawReason?.trim() || undefined;
    const current = await db.subscription.findUnique({
      where: { id },
      include: {
        plan: { include: { branchPrices: true } },
        soldAtBranch: { select: { id: true, currency: true } },
        member: { select: { id: true, memberNo: true, homeBranchId: true } },
        transferredIn: { select: { fee: true, fromSubscription: { select: { price: true } } } },
        changedIn: { select: { credit: true } },
        serviceBalances: { select: { reserved: true } },
        transferRequests: { where: { status: { in: ['PENDING_FIRST', 'PENDING_FINAL'] } }, select: { id: true } },
      },
    });
    if (!current) throw new NotFoundException();
    if (planId === current.planId) throw new BadRequestException('Choose another package');
    const today = todayIn(tz);
    const state = subscriptionState(current, today);
    if (state !== 'ACTIVE' && state !== 'UPCOMING') throw new ConflictException(`Only an active or upcoming subscription can change package (it is ${state})`);
    if (current.transferRequests.length > 0) throw new ConflictException('A transfer request for this subscription is waiting for approval');
    if (current.serviceBalances.some((b) => b.reserved > 0)) throw new ConflictException('Cancel the upcoming service bookings of this subscription first');
    if (options.checkReason && rules.reasonMode === 'REQUIRED' && (!reason || reason.length < 2)) throw new BadRequestException('A reason for the change is required');

    const next = await db.plan.findUnique({ where: { id: planId }, include: { branchPrices: true } });
    if (!next?.isActive || (next.branchId && next.branchId !== current.soldAtBranchId)) throw new BadRequestException('The package is not sold at this branch');
    const branch = current.soldAtBranch;
    const toList = listPriceAt(next, branch);
    if (!toList) throw new BadRequestException('The package has no price in this branch currency');
    if (toList.currency !== current.currency) throw new BadRequestException('The package is sold in another currency');
    const fromList = listPriceAt(current.plan, branch)?.price ?? current.listPrice;
    const direction = changeDirection(fromList, toList.price);
    if (direction === 'UPGRADE' && !rules.upgradeEnabled) throw new ConflictException('Upgrades are turned off in the subscription settings');
    if (direction === 'DOWNGRADE' && !rules.downgradeEnabled) throw new ConflictException('Downgrades are turned off in the subscription settings');

    // The days left from today (or from the later start of an upcoming subscription).
    const start = fromDbDate(current.startDate);
    const end = fromDbDate(current.endDate);
    const from = start > today ? start : today;
    const totalDays = daysBetween(start, end) + 1;
    const remainingDays = daysBetween(from, end) + 1;

    // The amount the credit is a share of. A subscription that came by transfer was given at price 0: its base is the
    // transfer fee or what the giver paid. One made by a change was paid for partly with the credit it carried.
    let base = ZERO;
    if (rules.creditMode !== 'NONE') {
      if (current.transferredIn) {
        base = rules.transferredCredit === 'ORIGINAL_PAID' ? current.transferredIn.fromSubscription.price : current.transferredIn.fee;
      } else if (rules.creditMode === 'LIST') {
        base = current.listPrice;
      } else {
        base = current.price.plus(current.changedIn?.credit ?? ZERO);
      }
    }
    const credit = changeCredit({ base, totalDays, remainingDays, totalSessions: current.plan.sessions, remainingSessions: current.remainingSessions });

    // The new subscription: today (or the upcoming start) for its full length, or to the current end date with the
    // list price for those days.
    const fullListPrice = toList.price;
    let listPrice = fullListPrice;
    let endDate = addDays(from, next.durationDays - 1);
    if (rules.startMode === 'KEEP_END') {
      endDate = end;
      if (remainingDays < next.durationDays) {
        listPrice = fullListPrice.times(remainingDays).dividedBy(next.durationDays).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      }
    }
    const newPrice = Prisma.Decimal.max(ZERO, listPrice.minus(credit));
    const excess = Prisma.Decimal.max(ZERO, credit.minus(listPrice));

    // The rules subscription.change.override passes.
    const breaks: ChangeRuleBreak[] = [];
    if (rules.maxCount > 0 && current.changeCount >= rules.maxCount) {
      breaks.push({ rule: 'maxCount', message: `This subscription already changed package ${current.changeCount} times; the limit is ${rules.maxCount}` });
    }
    if (rules.windowEnabled) {
      const limit = direction === 'UPGRADE' ? (current.plan.changeUpgradeDays ?? rules.upgradeDays) : (current.plan.changeDowngradeDays ?? rules.downgradeDays);
      const paidOn = todayIn(tz, current.createdAt);
      const since = daysBetween(paidOn, today);
      if (since > limit) {
        breaks.push({ rule: 'window', message: `${since} days have passed since payment; a ${direction === 'UPGRADE' ? 'upgrade' : 'downgrade'} is allowed within ${limit}` });
      }
    }
    if (breaksStage({ stageTypeIds: rules.stageTypeIds, direction, from: current.plan, to: next })) {
      breaks.push({
        rule: 'stage',
        message: direction === 'UPGRADE'
          ? 'This package type upgrades only to a longer package of the same type'
          : 'This package type downgrades only to a shorter package of the same type',
      });
    }

    return {
      rules, direction, current, member: current.member, toPlanId: next.id, listPrice, fullListPrice, credit, newPrice,
      fee: rules.fee, excess, currency: current.currency, today, startDate: from, endDate, remainingDays, breaks, reason,
    };
  }

  // The writes of a change: close the current subscription, sell the new one, then the fee, the excess and the record.
  private async apply(
    tx: Tx, staff: StaffContext, p: Prepared, dto: ChangeSubscriptionDto, overridden: string[], overrideReason: string | undefined,
  ): Promise<SubscriptionChangeResponse> {
    const { current, member } = p;
    const closed = await tx.subscription.updateMany({
      where: { id: current.id, status: 'ACTIVE' },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    if (closed.count !== 1) throw new ConflictException('Subscription changed meanwhile');

    // Whose sales the new subscription counts for; the original seller only while still staff at the branch.
    const original = current.sellerId ?? current.createdById;
    const sellerId = p.rules.commission === 'ORIGINAL_SELLER' && original && (await staffAtBranch(tx, original, current.soldAtBranchId))
      ? original
      : staff.userId;
    const keepEnd = p.rules.startMode === 'KEEP_END';
    const sale = await this.subs.sell(staff, {
      memberId: member.id,
      planId: p.toPlanId,
      branchId: current.soldAtBranchId,
      startDate: p.startDate,
      price: dto.price,
      sellerId,
      overrideReason: dto.overrideReason,
    }, tx, {
      change: {
        fromSubscriptionId: current.id,
        credit: p.credit,
        listPrice: keepEnd ? p.listPrice : undefined,
        endDate: keepEnd ? p.endDate : undefined,
        changeCount: current.changeCount + 1,
      },
    });
    const newPrice = toMoney(sale.price);

    const changeId = randomUUID();
    if (p.fee.greaterThan(0)) {
      await this.ledger.post(tx, {
        branchId: current.soldAtBranchId,
        currency: p.currency,
        sourceType: 'SUBSCRIPTION_CHANGE_FEE',
        sourceId: changeId,
        memo: `Package change fee for member ${member.memberNo}`,
        createdById: staff.userId,
        lines: [
          { account: ACCOUNTS.RECEIVABLES, memberId: member.id, debit: p.fee },
          { account: ACCOUNTS.MEMBERSHIP_REVENUE, credit: p.fee },
        ],
      });
    }
    // A downgrade credit above the new price goes back to the member's account when the settings say so.
    const excess = p.excess;
    const excessToBalance = p.rules.excessToBalance && excess.greaterThan(0);
    if (excessToBalance) {
      await this.ledger.post(tx, {
        branchId: current.soldAtBranchId,
        currency: p.currency,
        sourceType: 'SUBSCRIPTION_CHANGE_CREDIT',
        sourceId: changeId,
        memo: `Package change credit for member ${member.memberNo}`,
        createdById: staff.userId,
        lines: [
          { account: ACCOUNTS.MEMBERSHIP_REVENUE, debit: excess },
          { account: ACCOUNTS.RECEIVABLES, memberId: member.id, credit: excess },
        ],
      });
    }

    await tx.subscriptionChange.create({
      data: {
        id: changeId,
        fromSubscriptionId: current.id,
        toSubscriptionId: sale.id,
        memberId: member.id,
        branchId: current.soldAtBranchId,
        direction: p.direction,
        fromPlanId: current.planId,
        toPlanId: p.toPlanId,
        credit: p.credit,
        fee: p.fee,
        newPrice,
        excess,
        excessToBalance,
        currency: p.currency,
        reason: p.reason ?? null,
        overrideReason: overrideReason ?? null,
        overriddenRules: overridden,
        createdById: staff.userId,
      },
    });

    const data = {
      changeId, direction: p.direction, fromSubscriptionId: current.id, toSubscriptionId: sale.id,
      fromPlanId: current.planId, toPlanId: p.toPlanId, credit: fmt(p.credit), fee: fmt(p.fee), newPrice: fmt(newPrice),
      excess: fmt(excess), excessToBalance, currency: p.currency, startDate: sale.startDate, endDate: sale.endDate,
      reason: p.reason ?? null, ...(overridden.length > 0 ? { overriddenRules: overridden, overrideReason } : {}),
    };
    await this.audit.record({ action: 'SUBSCRIPTION_CHANGED', entity: 'subscription', entityId: current.id, branchId: current.soldAtBranchId, data }, tx);
    await this.audit.record({
      action: p.direction === 'UPGRADE' ? 'SUBSCRIPTION_UPGRADED' : 'SUBSCRIPTION_DOWNGRADED',
      entity: 'member', entityId: member.id, branchId: member.homeBranchId, data,
    }, tx);
    await this.outbox.append(tx, {
      eventType: 'membership.subscription.changed', aggregateType: 'subscription', aggregateId: sale.id,
      branchId: current.soldAtBranchId, currency: p.currency,
      payload: { changeId, subscriptionId: sale.id, memberId: member.id, fromSubscriptionId: current.id, direction: p.direction, amount: fmt(newPrice.plus(p.fee)), currency: p.currency },
    });

    return {
      changeId,
      direction: p.direction,
      fromSubscriptionId: current.id,
      toSubscriptionId: sale.id,
      credit: fmt(p.credit),
      fee: fmt(p.fee),
      newPrice: fmt(newPrice),
      excess: fmt(excess),
      excessToBalance,
      currency: p.currency,
      startDate: sale.startDate,
      endDate: sale.endDate,
      overriddenRules: overridden,
      balance: fmt(await this.ledger.memberBalance(member.id, p.currency, tx)),
      balanceCurrency: p.currency,
    };
  }
}

// The override reason is kept only when a rule was passed with it.
function overriddenReason(overridden: string[], reason: string | undefined): string | undefined {
  return overridden.length > 0 ? reason : undefined;
}
