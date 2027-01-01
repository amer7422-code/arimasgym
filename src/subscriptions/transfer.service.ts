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
import { readVisitDays } from '../entitlements/visit-days.store';
import { stopRuns } from '../follow-up/follow-up-runs';
import { WAITING_FOR_FIRST_VISIT } from './start-rules';
import { readPlanPolicy, sameTypeWhere } from './plan-policy';
import { subscriptionState } from './state';
import type {
  SubscriptionTransferResponse, TransferRequestResponse, TransferRequestStatus, TransferRulesResponse,
} from './subscriptions.response';
import type { TransferSubscriptionDto } from './subscriptions.dto';

// SUB-TRANSFER-01: Subscription settings → 3. Transfers between members (owner approved on 2026-12-22).
// A transfer closes the giver's subscription (status CANCELLED; its sale and payments stay as they were) and gives
// the receiver a new subscription at price 0 with what was left: the days and entry sessions always, and trainer
// sessions, invitations, freeze days and service balances when the settings say so. A transfer fee, when there is
// one, is charged to the payer's account (Dr receivables, Cr membership revenue) and counted for the credited seller
// in the sales report. Nothing is transferred while the section is off.
//
// SUB-TRANSFER-02: when the settings require approval, staff without subscription.transfer.approve send a request.
// An optional first approval (subscription.transfer.approve_first) comes before the final one, and the final
// approval makes the transfer, with every rule checked again. Nobody approves or rejects their own request, and the
// first and final approvals come from two people. Holders of the final approval transfer directly.

type Db = Prisma.TransactionClient | PrismaService;
type Tx = Prisma.TransactionClient;
type Rules = Awaited<ReturnType<typeof readTransferSettings>>;

const TX = { timeout: 20_000, maxWait: 10_000 } as const;
const PENDING: TransferRequestStatus[] = ['PENDING_FIRST', 'PENDING_FINAL'];

export async function readTransferSettings(db: Db) {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      transferEnabled: true, transferOtherBranch: true, transferMinRemainingDays: true, transferBlockDebt: true,
      transferNoRetransfer: true, transferQueueAfterActive: true, transferReasonMode: true, transferReasons: true,
      transferMoveTrainerSessions: true, transferMoveGuestPasses: true, transferMoveFreeze: true, transferMoveServices: true,
      transferKeepTrainer: true, transferFeeType: true, transferFeeValue: true, transferFeeLocked: true,
      transferFeePayer: true, transferFeeCredit: true, transferApprovalRequired: true, transferApprovalFirstStep: true,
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
    approvalRequired: s?.transferApprovalRequired ?? false,
    approvalFirstStep: s?.transferApprovalFirstStep ?? false,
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

// Who may act on a request at its current step. Pure, so the rules are tested without the database.
export function requestDecision(input: {
  status: string;
  actorId: string;
  requestedById: string;
  firstApprovedById: string | null;
  canApproveFirst: boolean;
  canApproveFinal: boolean;
}): { approve: boolean; reject: boolean; cancel: boolean } {
  const own = input.actorId === input.requestedById;
  if (input.status === 'PENDING_FIRST') {
    return { approve: !own && input.canApproveFirst, reject: !own && (input.canApproveFirst || input.canApproveFinal), cancel: own || input.canApproveFinal };
  }
  if (input.status === 'PENDING_FINAL') {
    const approve = !own && input.canApproveFinal && input.actorId !== input.firstApprovedById;
    return { approve, reject: !own && input.canApproveFinal, cancel: own || input.canApproveFinal };
  }
  return { approve: false, reject: false, cancel: false };
}

interface TransferInput {
  toMemberId: string;
  reason?: string;
  fee?: string;
  overrideReason?: string;
}

interface OverridePolicy {
  // The staff member acting holds subscription.transfer.override in the giver's branch.
  can: boolean;
  reason?: string;
  // Rules a request already passed with the requester's override; they pass again on approval.
  preApproved?: readonly string[];
}

type Plan = Awaited<ReturnType<SubscriptionTransferService['prepare']>>;

const REQUEST_INCLUDE = {
  fromMember: { select: { id: true, memberNo: true, fullName: true } },
  toMember: { select: { id: true, memberNo: true, fullName: true } },
} as const;

type RequestRow = Prisma.SubscriptionTransferRequestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

function requestView(row: RequestRow, transfer: SubscriptionTransferResponse | null = null): TransferRequestResponse {
  return {
    id: row.id,
    status: row.status as TransferRequestStatus,
    subscriptionId: row.subscriptionId,
    fromMember: row.fromMember,
    toMember: row.toMember,
    reason: row.reason,
    fee: row.fee === null ? null : fmt(row.fee),
    overriddenRules: row.overriddenRules,
    requestedById: row.requestedById,
    requestedAt: row.requestedAt.toISOString(),
    firstApprovedById: row.firstApprovedById,
    firstApprovedAt: row.firstApprovedAt?.toISOString() ?? null,
    decidedById: row.decidedById,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    transfer,
  };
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
      approvalRequired: r.approvalRequired,
      approvalFirstStep: r.approvalFirstStep,
    };
  }

  // A transfer made now. While the settings require approval, only holders of subscription.transfer.approve.
  async transfer(staff: StaffContext, id: string, dto: TransferSubscriptionDto): Promise<SubscriptionTransferResponse> {
    const sub = await this.giverOf(staff, id, dto.toMemberId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockMembers(tx, sub.memberId, dto.toMemberId);
      const plan = await this.prepare(tx, staff, id, sub.memberId, sub.timezone, dto, {
        can: hasPermission(staff, 'subscription.transfer.override', sub.homeBranchId),
        reason: dto.overrideReason?.trim() || undefined,
      });
      if (plan.rules.approvalRequired && !hasPermission(staff, 'subscription.transfer.approve', sub.homeBranchId)) {
        throw new ConflictException('Transfers need approval in the subscription settings; send a transfer request');
      }
      await this.refusePending(tx, id);
      return this.apply(tx, plan, staff.userId, null);
    }, TX);
  }

  // SUB-TRANSFER-02: ask for a transfer. The rules are checked now, so a request that cannot happen is refused at once.
  async request(staff: StaffContext, id: string, dto: TransferSubscriptionDto): Promise<TransferRequestResponse> {
    const sub = await this.giverOf(staff, id, dto.toMemberId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockMembers(tx, sub.memberId, dto.toMemberId);
      const plan = await this.prepare(tx, staff, id, sub.memberId, sub.timezone, dto, {
        can: hasPermission(staff, 'subscription.transfer.override', sub.homeBranchId),
        reason: dto.overrideReason?.trim() || undefined,
      });
      if (!plan.rules.approvalRequired) throw new ConflictException('Transfers do not need approval; transfer the subscription directly');
      await this.refusePending(tx, id);
      const row = await tx.subscriptionTransferRequest.create({
        data: {
          subscriptionId: id,
          fromMemberId: plan.giver.id,
          toMemberId: plan.receiver.id,
          branchId: plan.giver.homeBranchId,
          status: plan.rules.approvalFirstStep ? 'PENDING_FIRST' : 'PENDING_FINAL',
          reason: plan.reason ?? null,
          fee: dto.fee === undefined ? null : toMoney(dto.fee),
          overrideReason: plan.overridden.length > 0 ? plan.overrideReason ?? null : null,
          overriddenRules: plan.overridden,
          requestedById: staff.userId,
        },
        include: REQUEST_INCLUDE,
      });
      await this.audit.record({
        action: 'SUBSCRIPTION_TRANSFER_REQUESTED', entity: 'member', entityId: plan.giver.id, branchId: plan.giver.homeBranchId,
        data: {
          requestId: row.id, subscriptionId: id, toMemberId: plan.receiver.id, otherMemberNo: plan.receiver.memberNo, status: row.status,
          reason: row.reason, fee: row.fee === null ? null : fmt(row.fee), ...(plan.overridden.length > 0 ? { overriddenRules: plan.overridden, overrideReason: row.overrideReason } : {}),
        },
      }, tx);
      return requestView(row);
    }, TX);
  }

  // The first approval moves the request on; the final approval makes the transfer.
  async approve(staff: StaffContext, requestId: string): Promise<TransferRequestResponse> {
    const found = await this.visibleRequest(staff, requestId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockMembers(tx, found.fromMemberId, found.toMemberId);
      const row = await this.lockRequest(tx, requestId);
      const may = this.decisionFor(staff, row);
      if (!may.approve) throw this.notAllowed(staff, row, 'approve');

      if (row.status === 'PENDING_FIRST') {
        const moved = await tx.subscriptionTransferRequest.update({
          where: { id: row.id },
          data: { status: 'PENDING_FINAL', firstApprovedById: staff.userId, firstApprovedAt: new Date() },
          include: REQUEST_INCLUDE,
        });
        await this.audit.record({
          action: 'SUBSCRIPTION_TRANSFER_FIRST_APPROVED', entity: 'member', entityId: row.fromMemberId, branchId: row.branchId,
          data: { requestId: row.id, subscriptionId: row.subscriptionId, toMemberId: row.toMemberId, otherMemberNo: row.toMember.memberNo },
        }, tx);
        return requestView(moved);
      }

      const giver = await tx.member.findUniqueOrThrow({ where: { id: row.fromMemberId }, select: { homeBranch: { select: { timezone: true } } } });
      const plan = await this.prepare(tx, staff, row.subscriptionId, row.fromMemberId, giver.homeBranch.timezone, {
        toMemberId: row.toMemberId,
        reason: row.reason ?? undefined,
        fee: row.fee === null ? undefined : fmt(row.fee),
        overrideReason: row.overrideReason ?? undefined,
      }, {
        can: hasPermission(staff, 'subscription.transfer.override', row.branchId),
        reason: row.overrideReason ?? undefined,
        preApproved: row.overriddenRules,
      }, { checkReceiverScope: false });
      // The requester made the transfer; the approver let it happen.
      const transfer = await this.apply(tx, plan, row.requestedById, row.id);
      const done = await tx.subscriptionTransferRequest.update({
        where: { id: row.id },
        data: { status: 'APPROVED', decidedById: staff.userId, decidedAt: new Date(), transferId: transfer.transferId },
        include: REQUEST_INCLUDE,
      });
      return requestView(done, transfer);
    }, TX);
  }

  async reject(staff: StaffContext, requestId: string, note: string): Promise<TransferRequestResponse> {
    return this.close(staff, requestId, 'reject', note.trim());
  }

  async cancel(staff: StaffContext, requestId: string): Promise<TransferRequestResponse> {
    return this.close(staff, requestId, 'cancel', null);
  }

  private async close(staff: StaffContext, requestId: string, act: 'reject' | 'cancel', note: string | null): Promise<TransferRequestResponse> {
    if (act === 'reject' && (!note || note.length < 3)) throw new BadRequestException('Write why the request is rejected');
    const found = await this.visibleRequest(staff, requestId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockMembers(tx, found.fromMemberId, found.toMemberId);
      const row = await this.lockRequest(tx, requestId);
      const may = this.decisionFor(staff, row);
      if (!may[act]) throw this.notAllowed(staff, row, act);
      const closed = await tx.subscriptionTransferRequest.update({
        where: { id: row.id },
        data: { status: act === 'reject' ? 'REJECTED' : 'CANCELLED', decidedById: staff.userId, decidedAt: new Date(), decisionNote: note },
        include: REQUEST_INCLUDE,
      });
      await this.audit.record({
        action: act === 'reject' ? 'SUBSCRIPTION_TRANSFER_REJECTED' : 'SUBSCRIPTION_TRANSFER_REQUEST_CANCELLED',
        entity: 'member', entityId: row.fromMemberId, branchId: row.branchId,
        data: { requestId: row.id, subscriptionId: row.subscriptionId, toMemberId: row.toMemberId, otherMemberNo: row.toMember.memberNo, note },
      }, tx);
      return requestView(closed);
    }, TX);
  }

  private decisionFor(staff: StaffContext, row: RequestRow) {
    return requestDecision({
      status: row.status,
      actorId: staff.userId,
      requestedById: row.requestedById,
      firstApprovedById: row.firstApprovedById,
      canApproveFirst: hasPermission(staff, 'subscription.transfer.approve_first', row.branchId),
      canApproveFinal: hasPermission(staff, 'subscription.transfer.approve', row.branchId),
    });
  }

  private notAllowed(staff: StaffContext, row: RequestRow, act: 'approve' | 'reject' | 'cancel') {
    if (!PENDING.includes(row.status as TransferRequestStatus)) return new ConflictException(`The request is already ${row.status}`);
    if (act !== 'cancel' && row.requestedById === staff.userId) return new ForbiddenException('Nobody approves or rejects their own transfer request');
    if (act === 'approve' && row.firstApprovedById === staff.userId) return new ForbiddenException('The final approval comes from someone other than the first approver');
    const needed = row.status === 'PENDING_FIRST' && act !== 'cancel' ? 'subscription.transfer.approve_first' : 'subscription.transfer.approve';
    return new ForbiddenException(`This step needs ${needed}`);
  }

  private async giverOf(staff: StaffContext, id: string, toMemberId: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id },
      select: { memberId: true, member: { select: { homeBranchId: true, homeBranch: { select: { timezone: true } } } } },
    });
    if (!sub || !canAccessBranch(staff, sub.member.homeBranchId)) throw new NotFoundException();
    if (!hasPermission(staff, 'subscription.transfer', sub.member.homeBranchId)) throw new ForbiddenException('Transferring a subscription needs subscription.transfer');
    if (toMemberId === sub.memberId) throw new BadRequestException('Choose another member to receive the subscription');
    return { memberId: sub.memberId, homeBranchId: sub.member.homeBranchId, timezone: sub.member.homeBranch.timezone };
  }

  private async visibleRequest(staff: StaffContext, requestId: string) {
    const found = await this.prisma.subscriptionTransferRequest.findUnique({
      where: { id: requestId },
      select: { fromMemberId: true, toMemberId: true, branchId: true },
    });
    if (!found || !canAccessBranch(staff, found.branchId)) throw new NotFoundException();
    return found;
  }

  // Both members' subscriptions change: lock them in one order so two transfers cannot wait on each other.
  private async lockMembers(tx: Tx, a: string, b: string) {
    for (const memberId of [a, b].sort()) {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`);
    }
  }

  private async lockRequest(tx: Tx, requestId: string): Promise<RequestRow> {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "subscription_transfer_requests" WHERE "id" = CAST(${requestId} AS uuid) FOR UPDATE`);
    const row = await tx.subscriptionTransferRequest.findUnique({ where: { id: requestId }, include: REQUEST_INCLUDE });
    if (!row) throw new NotFoundException();
    return row;
  }

  // One request waits per subscription, and no transfer goes around a waiting request.
  private async refusePending(tx: Tx, subscriptionId: string) {
    const waiting = await tx.subscriptionTransferRequest.findFirst({ where: { subscriptionId, status: { in: PENDING } }, select: { id: true } });
    if (waiting) throw new ConflictException('A transfer request for this subscription is waiting for approval');
  }

  // Every check of a transfer, with nothing written. Runs inside the transaction that holds both members' locks.
  async prepare(
    tx: Tx, staff: StaffContext, id: string, giverId: string, tz: string, input: TransferInput, override: OverridePolicy,
    options: { checkReceiverScope: boolean } = { checkReceiverScope: true },
  ) {
    const reason = input.reason?.trim() || undefined;
    const rules = await readTransferSettings(tx);
    if (!rules.enabled) throw new ConflictException('Transfers between members are turned off in the subscription settings');
    const [current, giver, receiver] = await Promise.all([
      tx.subscription.findUnique({ where: { id }, include: { transferredIn: { select: { id: true } }, serviceBalances: true, plan: { select: { typeId: true } } } }),
      tx.member.findUnique({ where: { id: giverId }, select: { id: true, memberNo: true, fullName: true, homeBranchId: true } }),
      tx.member.findUnique({ where: { id: input.toMemberId }, select: { id: true, memberNo: true, fullName: true, homeBranchId: true, status: true } }),
    ]);
    if (!current || !giver || current.memberId !== giver.id) throw new NotFoundException();
    if (!receiver || (options.checkReceiverScope && !canAccessBranch(staff, receiver.homeBranchId))) throw new NotFoundException('The receiving member was not found');
    if (receiver.status !== 'ACTIVE') throw new ConflictException('The receiving member is not active');
    const today = todayIn(tz);
    const state = subscriptionState(current, today);
    if (state !== 'ACTIVE' && state !== 'UPCOMING') throw new ConflictException(`Only an active or upcoming subscription can be transferred (it is ${state})`);
    if (current.awaitingFirstVisit) throw new ConflictException(WAITING_FOR_FIRST_VISIT);
    if (rules.reasonMode === 'REQUIRED' && (!reason || reason.length < 2)) throw new BadRequestException('A transfer reason is required');
    if (current.serviceBalances.some((b) => b.reserved > 0)) throw new ConflictException('Cancel the upcoming service bookings of this subscription first');

    // subscription.transfer.override passes these rules with a written reason.
    const overridden: string[] = [];
    const refuse = (rule: string, message: string) => {
      if (override.preApproved?.includes(rule) || (override.can && override.reason)) { overridden.push(rule); return; }
      throw new ConflictException(override.can ? `${message}. Write an override reason to transfer anyway` : message);
    };
    if (receiver.homeBranchId !== giver.homeBranchId && !rules.otherBranch) refuse('otherBranch', 'The receiving member belongs to another branch');
    if (rules.noRetransfer && current.transferredIn) refuse('noRetransfer', 'This subscription came by transfer and cannot be transferred again');
    if (rules.blockDebt) {
      const owed = await this.ledger.memberBalance(giver.id, current.currency, tx);
      if (owed.greaterThan(0)) refuse('debt', `The member giving the subscription owes ${fmt(owed)} ${current.currency}`);
    }

    // SUB-PLANS-01: with overlapByType, only the receiver's subscriptions of the same package type count.
    const sameType = sameTypeWhere(await readPlanPolicy(tx), current.plan.typeId);
    const receiverFrozen = await tx.subscription.findFirst({ where: { memberId: receiver.id, status: 'FROZEN', ...sameType }, select: { id: true } });
    if (receiverFrozen) throw new ConflictException('The receiving member has a frozen subscription; unfreeze it first');
    const latest = await tx.subscription.findFirst({
      where: { memberId: receiver.id, status: { not: 'CANCELLED' }, endDate: { gte: toDbDate(today) }, ...sameType },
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
      where: { memberId: receiver.id, status: { not: 'CANCELLED' }, startDate: { lte: toDbDate(dates.endDate) }, endDate: { gte: toDbDate(dates.startDate) }, ...sameType },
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
    if (input.fee !== undefined) {
      const asked = toMoney(input.fee);
      if (rules.feeLocked && !asked.equals(defaultFee)) throw new BadRequestException(`The transfer fee is fixed at ${fmt(defaultFee)} in the settings`);
      fee = asked;
    }
    return { rules, current, giver, receiver, dates, fee, overridden, reason, overrideReason: override.reason };
  }

  // The writes of a transfer. actorUserId made it: the staff member who transferred, or who sent the approved request.
  private async apply(tx: Tx, plan: Plan, actorUserId: string, requestId: string | null): Promise<SubscriptionTransferResponse> {
    const { rules, current, giver, receiver, dates, fee, overridden, reason, overrideReason } = plan;
    const id = current.id;
    const payerId = rules.feePayer === 'GIVER' ? giver.id : receiver.id;
    const creditedSellerId = rules.feeCredit === 'TRANSFER_STAFF' ? actorUserId : (current.sellerId ?? current.createdById);

    // What the receiver gets besides the days and entry sessions.
    const guestUsed = rules.moveGuestPasses ? await tx.lead.count({ where: { inviteSubscriptionId: current.id } }) : 0;
    const guestPasses = rules.moveGuestPasses ? Math.max(0, current.guestPassesTotal - guestUsed) : 0;
    const freezeLeft = rules.moveFreeze ? Math.max(0, current.maxFreezeDays - current.frozenDaysUsed) : 0;
    const trainerSessions = current.remainingTrainerSessions === null ? null : (rules.moveTrainerSessions ? current.remainingTrainerSessions : 0);
    // PKG-DAYS-01: a weekly or monthly limit goes over as it is, counted from the receiver's own start; of a limit over
    // the whole subscription only the days not yet used go over.
    const visitDaysLimit = current.visitDaysPeriod === 'SUBSCRIPTION'
      ? ((await readVisitDays(tx, [current], dates.startDate)).get(current.id)?.left ?? current.visitDaysLimit)
      : current.visitDaysLimit;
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
        // SUB-REASONS-02: a received subscription is not a discounted sale.
        discountAmount: new Prisma.Decimal(0),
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
        visitDaysLimit,
        visitDaysPeriod: current.visitDaysPeriod,
        maxFreezeDays: freezeLeft,
        minFreezeDays: current.minFreezeDays,
        freezeMinimumExtends: current.freezeMinimumExtends,
        guestPassesTotal: guestPasses,
        createdById: actorUserId,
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
        createdById: actorUserId,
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
        overrideReason: overridden.length > 0 ? overrideReason ?? null : null,
        overriddenRules: overridden,
        createdById: actorUserId,
      },
    });

    const data = {
      transferId, fromSubscriptionId: current.id, toSubscriptionId: received.id, fromMemberId: giver.id, toMemberId: receiver.id,
      startDate: dates.startDate, endDate: dates.endDate, remainingDays: dates.remainingDays,
      fee: fmt(fee), currency: current.currency, ...(fee.greaterThan(0) ? { feePayerMemberId: payerId, creditedSellerId } : {}),
      reason: reason ?? null, ...(overridden.length > 0 ? { overriddenRules: overridden, overrideReason } : {}),
      ...(requestId ? { requestId } : {}),
    };
    await this.audit.record({ action: 'SUBSCRIPTION_TRANSFERRED', entity: 'subscription', entityId: current.id, branchId: current.soldAtBranchId, data }, tx);
    // Each member's activity timeline shows its side of the transfer.
    await this.audit.record({ action: 'SUBSCRIPTION_TRANSFERRED_OUT', entity: 'member', entityId: giver.id, branchId: giver.homeBranchId, data: { ...data, otherMemberNo: receiver.memberNo } }, tx);
    // FOLLOW-UP-01: whoever received a subscription has one, so the steps meant to bring them back end.
    await stopRuns(tx, this.audit, { memberId: receiver.id }, 'SUBSCRIBED', actorUserId);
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
  }
}
