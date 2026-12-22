import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, daysBetween, fromDbDate, todayIn, toDbDate } from '../common/dates';
import { fmt, toMoney } from '../common/money';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { subscriptionState } from './state';
import type { SubscriptionTransferResponse, TransferRulesResponse } from './subscriptions.response';
import type { TransferSubscriptionDto } from './subscriptions.dto';

// SUB-TRANSFER-01: Subscription settings → 3. Transfers between members (owner approved on 2026-12-22).
// A transfer closes the giver's subscription (status CANCELLED; its sale and payments stay as they were) and gives
// the receiver a new subscription at price 0 with what was left: the days and entry sessions always, and trainer
// sessions, invitations, freeze days and service balances when the settings say so. A transfer fee, when there is
// one, is charged to the payer's account (Dr receivables, Cr membership revenue) and counted for the credited seller
// in the sales report. Nothing is transferred while the section is off.

type Db = Prisma.TransactionClient | PrismaService;
type Rules = Awaited<ReturnType<typeof readTransferSettings>>;

const TX = { timeout: 20_000, maxWait: 10_000 } as const;

export async function readTransferSettings(db: Db) {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      transferEnabled: true, transferOtherBranch: true, transferMinRemainingDays: true, transferBlockDebt: true,
      transferNoRetransfer: true, transferQueueAfterActive: true, transferReasonMode: true, transferReasons: true,
      transferMoveTrainerSessions: true, transferMoveGuestPasses: true, transferMoveFreeze: true, transferMoveServices: true,
      transferKeepTrainer: true, transferFeeType: true, transferFeeValue: true, transferFeeLocked: true,
      transferFeePayer: true, transferFeeCredit: true,
    },
  });
  const mode = s?.transferReasonMode;
  return {
    enabled: s?.transferEnabled ?? false,
    otherBranch: s?.transferOtherBranch ?? false,
    minRemainingDays: s?.transferMinRemainingDays ?? 0,
    blockDebt: s?.transferBlockDebt ?? true,
    noRetransfer: s?.transferNoRetransfer ?? false,
    queueAfterActive: s?.transferQueueAfterActive ?? false,
    reasonMode: (mode === 'HIDDEN' || mode === 'REQUIRED' ? mode : 'OPTIONAL') as 'HIDDEN' | 'OPTIONAL' | 'REQUIRED',
    reasons: s?.transferReasons ?? [],
    moveTrainerSessions: s?.transferMoveTrainerSessions ?? true,
    moveGuestPasses: s?.transferMoveGuestPasses ?? true,
    moveFreeze: s?.transferMoveFreeze ?? true,
    moveServices: s?.transferMoveServices ?? true,
    keepTrainer: s?.transferKeepTrainer ?? false,
    feeType: (s?.transferFeeType === 'PERCENT' ? 'PERCENT' : 'FIXED') as 'FIXED' | 'PERCENT',
    feeValue: s?.transferFeeValue ?? new Prisma.Decimal(0),
    feeLocked: s?.transferFeeLocked ?? false,
    feePayer: (s?.transferFeePayer === 'GIVER' ? 'GIVER' : 'RECEIVER') as 'RECEIVER' | 'GIVER',
    feeCredit: (s?.transferFeeCredit === 'TRANSFER_STAFF' ? 'TRANSFER_STAFF' : 'ORIGINAL_SELLER') as 'ORIGINAL_SELLER' | 'TRANSFER_STAFF',
  };
}

// The default fee: the fixed amount, or the percent of what the subscription was sold for.
export function defaultTransferFee(rules: Pick<Rules, 'feeType' | 'feeValue'>, price: Prisma.Decimal): Prisma.Decimal {
  if (rules.feeType === 'PERCENT') return price.times(rules.feeValue).dividedBy(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return rules.feeValue;
}

// The receiver's dates: the days left on the giver's subscription, from today (or its own later start), moved past
// the receiver's current subscription when the settings say so.
export function receiverDates(input: { today: string; giverStart: string; giverEnd: string; receiverLatestEnd: string | null; queueAfterActive: boolean }) {
  const from = input.giverStart > input.today ? input.giverStart : input.today;
  const remainingDays = daysBetween(from, input.giverEnd) + 1;
  const start = input.queueAfterActive && input.receiverLatestEnd && input.receiverLatestEnd >= from ? addDays(input.receiverLatestEnd, 1) : from;
  return { remainingDays, startDate: start, endDate: addDays(start, remainingDays - 1) };
}

@Injectable()
export class SubscriptionTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly ledger: LedgerService,
  ) {}

  async rules(): Promise<TransferRulesResponse> {
    const r = await readTransferSettings(this.prisma);
    return {
      enabled: r.enabled,
      otherBranch: r.otherBranch,
      minRemainingDays: r.minRemainingDays,
      blockDebt: r.blockDebt,
      noRetransfer: r.noRetransfer,
      queueAfterActive: r.queueAfterActive,
      reasonMode: r.reasonMode,
      reasons: r.reasons,
      feeType: r.feeType,
      feeValue: fmt(r.feeValue),
      feeLocked: r.feeLocked,
      feePayer: r.feePayer,
    };
  }

  async transfer(staff: StaffContext, id: string, dto: TransferSubscriptionDto): Promise<SubscriptionTransferResponse> {
    const reason = dto.reason?.trim() || undefined;
    const overrideReason = dto.overrideReason?.trim() || undefined;
    const sub = await this.prisma.subscription.findUnique({
      where: { id },
      select: { memberId: true, member: { select: { homeBranchId: true, homeBranch: { select: { timezone: true } } } } },
    });
    if (!sub || !canAccessBranch(staff, sub.member.homeBranchId)) throw new NotFoundException();
    if (!hasPermission(staff, 'subscription.transfer', sub.member.homeBranchId)) throw new ForbiddenException('Transferring a subscription needs subscription.transfer');
    if (dto.toMemberId === sub.memberId) throw new BadRequestException('Choose another member to receive the subscription');
    const tz = sub.member.homeBranch.timezone;

    return this.prisma.$transaction(async (tx) => {
      const rules = await readTransferSettings(tx);
      if (!rules.enabled) throw new ConflictException('Transfers between members are turned off in the subscription settings');
      // Both members' subscriptions change: lock them in one order so two transfers cannot wait on each other.
      for (const memberId of [sub.memberId, dto.toMemberId].sort()) {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`);
      }
      const [current, giver, receiver] = await Promise.all([
        tx.subscription.findUnique({ where: { id }, include: { transferredIn: { select: { id: true } }, serviceBalances: true } }),
        tx.member.findUnique({ where: { id: sub.memberId }, select: { id: true, memberNo: true, fullName: true, homeBranchId: true } }),
        tx.member.findUnique({ where: { id: dto.toMemberId }, select: { id: true, memberNo: true, fullName: true, homeBranchId: true, status: true } }),
      ]);
      if (!current || !giver) throw new NotFoundException();
      if (!receiver || !canAccessBranch(staff, receiver.homeBranchId)) throw new NotFoundException('The receiving member was not found');
      if (receiver.status !== 'ACTIVE') throw new ConflictException('The receiving member is not active');
      const today = todayIn(tz);
      const state = subscriptionState(current, today);
      if (state !== 'ACTIVE' && state !== 'UPCOMING') throw new ConflictException(`Only an active or upcoming subscription can be transferred (it is ${state})`);
      if (rules.reasonMode === 'REQUIRED' && (!reason || reason.length < 2)) throw new BadRequestException('A transfer reason is required');
      if (current.serviceBalances.some((b) => b.reserved > 0)) throw new ConflictException('Cancel the upcoming service bookings of this subscription first');

      // subscription.transfer.override passes these rules with a written reason.
      const canOverride = hasPermission(staff, 'subscription.transfer.override', giver.homeBranchId);
      const overridden: string[] = [];
      const refuse = (rule: string, message: string) => {
        if (canOverride && overrideReason) { overridden.push(rule); return; }
        throw new ConflictException(canOverride ? `${message}. Write an override reason to transfer anyway` : message);
      };
      if (receiver.homeBranchId !== giver.homeBranchId && !rules.otherBranch) refuse('otherBranch', 'The receiving member belongs to another branch');
      if (rules.noRetransfer && current.transferredIn) refuse('noRetransfer', 'This subscription came by transfer and cannot be transferred again');
      if (rules.blockDebt) {
        const owed = await this.ledger.memberBalance(giver.id, current.currency, tx);
        if (owed.greaterThan(0)) refuse('debt', `The member giving the subscription owes ${fmt(owed)} ${current.currency}`);
      }

      const receiverFrozen = await tx.subscription.findFirst({ where: { memberId: receiver.id, status: 'FROZEN' }, select: { id: true } });
      if (receiverFrozen) throw new ConflictException('The receiving member has a frozen subscription; unfreeze it first');
      const latest = await tx.subscription.findFirst({
        where: { memberId: receiver.id, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) } },
        orderBy: { endDate: 'desc' },
        select: { endDate: true },
      });
      const dates = receiverDates({
        today,
        giverStart: fromDbDate(current.startDate),
        giverEnd: fromDbDate(current.endDate),
        receiverLatestEnd: latest ? fromDbDate(latest.endDate) : null,
        queueAfterActive: rules.queueAfterActive,
      });
      if (rules.minRemainingDays > 0 && dates.remainingDays < rules.minRemainingDays) {
        refuse('minRemainingDays', `Only ${dates.remainingDays} days are left; a transfer needs at least ${rules.minRemainingDays}`);
      }
      const overlap = await tx.subscription.findFirst({
        where: { memberId: receiver.id, status: { not: 'CANCELLED' }, startDate: { lte: toDbDate(dates.endDate) }, endDate: { gte: toDbDate(dates.startDate) } },
        select: { id: true },
      });
      if (overlap) {
        throw new ConflictException(rules.queueAfterActive
          ? 'The receiving member has a subscription on these dates'
          : 'The receiving member has a subscription on these dates; turn on "start after the current subscription" in the settings to queue it');
      }

      // The fee: the settings' default, or the amount staff wrote when the fee is not locked.
      const defaultFee = defaultTransferFee(rules, current.price);
      let fee = defaultFee;
      if (dto.fee !== undefined) {
        const asked = toMoney(dto.fee);
        if (rules.feeLocked && !asked.equals(defaultFee)) throw new BadRequestException(`The transfer fee is fixed at ${fmt(defaultFee)} in the settings`);
        fee = asked;
      }
      const payerId = rules.feePayer === 'GIVER' ? giver.id : receiver.id;
      const creditedSellerId = rules.feeCredit === 'TRANSFER_STAFF' ? staff.userId : (current.sellerId ?? current.createdById);

      // What the receiver gets besides the days and entry sessions.
      const guestUsed = rules.moveGuestPasses ? await tx.lead.count({ where: { inviteSubscriptionId: current.id } }) : 0;
      const guestPasses = rules.moveGuestPasses ? Math.max(0, current.guestPassesTotal - guestUsed) : 0;
      const freezeLeft = rules.moveFreeze ? Math.max(0, current.maxFreezeDays - current.frozenDaysUsed) : 0;
      const trainerSessions = current.remainingTrainerSessions === null ? null : (rules.moveTrainerSessions ? current.remainingTrainerSessions : 0);
      const allowedBranchIds = current.access === 'HOME_BRANCH' ? [receiver.homeBranchId] : current.access === 'SELECTED_BRANCHES' ? current.allowedBranchIds : [];

      const closed = await tx.subscription.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
      if (closed.count !== 1) throw new ConflictException('Subscription changed meanwhile');
      const received = await tx.subscription.create({
        data: {
          memberId: receiver.id,
          planId: current.planId,
          soldAtBranchId: current.soldAtBranchId,
          startDate: toDbDate(dates.startDate),
          endDate: toDbDate(dates.endDate),
          listPrice: new Prisma.Decimal(0),
          price: new Prisma.Decimal(0),
          currency: current.currency,
          access: current.access,
          allowedBranchIds,
          remainingSessions: current.remainingSessions,
          remainingTrainerSessions: trainerSessions,
          trainerSessionDeductionMode: current.trainerSessionDeductionMode,
          attendanceDays: current.attendanceDays,
          attendanceDaysEnabled: current.attendanceDaysEnabled,
          attendanceDaysEnforced: current.attendanceDaysEnforced,
          attendanceTimesEnabled: current.attendanceTimesEnabled,
          attendanceTimesEnforced: current.attendanceTimesEnforced,
          accessWindows: current.accessWindows ?? undefined,
          maxFreezeDays: freezeLeft,
          minFreezeDays: current.minFreezeDays,
          freezeMinimumExtends: current.freezeMinimumExtends,
          guestPassesTotal: guestPasses,
          createdById: staff.userId,
          sellerId: current.sellerId,
          trainerId: rules.keepTrainer ? current.trainerId : null,
        },
      });
      if (rules.moveServices) {
        const left = current.serviceBalances.filter((b) => b.total - b.used > 0);
        if (left.length > 0) {
          await tx.subscriptionServiceBalance.createMany({ data: left.map((b) => ({ subscriptionId: received.id, serviceId: b.serviceId, total: b.total - b.used, used: 0 })) });
        }
      }

      const transferId = randomUUID();
      let journalEntryId: string | null = null;
      if (fee.greaterThan(0)) {
        journalEntryId = await this.ledger.post(tx, {
          branchId: current.soldAtBranchId,
          currency: current.currency,
          sourceType: 'SUBSCRIPTION_TRANSFER_FEE',
          sourceId: transferId,
          memo: `Transfer fee: member ${giver.memberNo} to member ${receiver.memberNo}`,
          createdById: staff.userId,
          lines: [
            { account: ACCOUNTS.RECEIVABLES, memberId: payerId, debit: fee },
            { account: ACCOUNTS.MEMBERSHIP_REVENUE, credit: fee },
          ],
        });
      }
      await tx.subscriptionTransfer.create({
        data: {
          id: transferId,
          fromSubscriptionId: current.id,
          toSubscriptionId: received.id,
          fromMemberId: giver.id,
          toMemberId: receiver.id,
          branchId: current.soldAtBranchId,
          remainingDays: dates.remainingDays,
          fee,
          currency: current.currency,
          feePayerMemberId: fee.greaterThan(0) ? payerId : null,
          creditedSellerId: fee.greaterThan(0) ? creditedSellerId : null,
          journalEntryId,
          reason: reason ?? null,
          overrideReason: overridden.length > 0 ? overrideReason : null,
          overriddenRules: overridden,
          createdById: staff.userId,
        },
      });

      const data = {
        transferId, fromSubscriptionId: current.id, toSubscriptionId: received.id, fromMemberId: giver.id, toMemberId: receiver.id,
        startDate: dates.startDate, endDate: dates.endDate, remainingDays: dates.remainingDays,
        fee: fmt(fee), currency: current.currency, ...(fee.greaterThan(0) ? { feePayerMemberId: payerId, creditedSellerId } : {}),
        reason: reason ?? null, ...(overridden.length > 0 ? { overriddenRules: overridden, overrideReason } : {}),
      };
      await this.audit.record({ action: 'SUBSCRIPTION_TRANSFERRED', entity: 'subscription', entityId: current.id, branchId: current.soldAtBranchId, data }, tx);
      // Each member's activity timeline shows its side of the transfer.
      await this.audit.record({ action: 'SUBSCRIPTION_TRANSFERRED_OUT', entity: 'member', entityId: giver.id, branchId: giver.homeBranchId, data: { ...data, otherMemberNo: receiver.memberNo } }, tx);
      await this.audit.record({ action: 'SUBSCRIPTION_TRANSFERRED_IN', entity: 'member', entityId: receiver.id, branchId: receiver.homeBranchId, data: { ...data, otherMemberNo: giver.memberNo } }, tx);
      // Two events, one per member, so each WhatsApp automation has its own (SUBSCRIPTION_TRANSFERRED_OUT and _IN).
      await this.outbox.append(tx, {
        eventType: 'membership.subscription.transferred_out', aggregateType: 'subscription', aggregateId: current.id,
        branchId: current.soldAtBranchId, currency: current.currency,
        payload: { transferId, subscriptionId: current.id, memberId: giver.id, toMemberId: receiver.id, toSubscriptionId: received.id, fee: fmt(fee), currency: current.currency },
      });
      await this.outbox.append(tx, {
        eventType: 'membership.subscription.transferred_in', aggregateType: 'subscription', aggregateId: received.id,
        branchId: current.soldAtBranchId, currency: current.currency,
        payload: { transferId, subscriptionId: received.id, memberId: receiver.id, fromMemberId: giver.id, fromSubscriptionId: current.id, fee: fmt(fee), currency: current.currency },
      });

      return {
        transferId,
        fromSubscriptionId: current.id,
        toSubscriptionId: received.id,
        fromMember: { id: giver.id, memberNo: giver.memberNo, fullName: giver.fullName },
        toMember: { id: receiver.id, memberNo: receiver.memberNo, fullName: receiver.fullName },
        startDate: dates.startDate,
        endDate: dates.endDate,
        remainingDays: dates.remainingDays,
        fee: fmt(fee),
        currency: current.currency,
        feePayerMemberId: fee.greaterThan(0) ? payerId : null,
        overriddenRules: overridden,
      };
    }, TX);
  }
}
