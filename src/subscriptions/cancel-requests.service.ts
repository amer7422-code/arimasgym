import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { canAccessBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { fmt } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { assessCancel, readCancelSettings } from './cancel-rules';
import { SubscriptionsService } from './subscriptions.service';
import { requestDecision } from './transfer.service';
import type { CancelRequestResponse, CancelRequestStatus } from './subscriptions.response';
import type { CancelDto } from './subscriptions.dto';

// SUB-CANCEL-02: Subscription settings → 5. Refunds and cancellations: cancellations that need approval (owner
// approved on 2026-12-24). While the settings require approval, staff without subscription.cancel.approve send a
// request; the subscription stays as it is. An optional first approval (subscription.cancel.approve_first) comes
// before the final one, and the final approval cancels the subscription with the settings of that day (the credit,
// fee and refund offer), every rule checked again except those the requester already passed with the override.
// Nobody approves or rejects their own request, and the first and final approvals come from two people. Holders of
// the final approval cancel directly. The steps are decided as for transfer requests (requestDecision).

type Tx = Prisma.TransactionClient;
const TX = { timeout: 20_000, maxWait: 10_000 } as const;
const PENDING: CancelRequestStatus[] = ['PENDING_FIRST', 'PENDING_FINAL'];

const REQUEST_INCLUDE = {
  member: { select: { id: true, memberNo: true, fullName: true } },
  subscription: { select: { plan: { select: { name: true } } } },
} as const;

type RequestRow = Prisma.SubscriptionCancelRequestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

function requestView(row: RequestRow, result: CancelRequestResponse['result'] = null): CancelRequestResponse {
  return {
    id: row.id,
    status: row.status as CancelRequestStatus,
    subscriptionId: row.subscriptionId,
    planName: row.subscription.plan.name,
    member: row.member,
    reason: row.reason,
    overriddenRules: row.overriddenRules,
    estimatedCredit: fmt(row.estimatedCredit),
    estimatedFee: fmt(row.estimatedFee),
    currency: row.currency,
    requestedById: row.requestedById,
    requestedAt: row.requestedAt.toISOString(),
    firstApprovedById: row.firstApprovedById,
    firstApprovedAt: row.firstApprovedAt?.toISOString() ?? null,
    decidedById: row.decidedById,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    result,
  };
}

@Injectable()
export class SubscriptionCancelRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly subs: SubscriptionsService,
  ) {}

  // Ask for a cancellation. The rules are checked now, so a request that cannot happen is refused at once, and the
  // request keeps what the cancel would credit and charge today.
  async request(staff: StaffContext, id: string, dto: CancelDto): Promise<CancelRequestResponse> {
    const sub = await this.subscriptionOf(staff, id);
    const reasonText = dto.reason?.trim() || undefined;
    const overrideReason = dto.overrideReason?.trim() || undefined;
    return this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, sub.memberId);
      const rules = await readCancelSettings(tx);
      if (!rules.approvalRequired) throw new ConflictException('Cancellations do not need approval; cancel the subscription directly');
      const current = await tx.subscription.findUnique({ where: { id }, include: { plan: { select: { sessions: true } } } });
      if (!current || current.status === 'CANCELLED') throw new ConflictException('Subscription is already cancelled');
      await this.refusePending(tx, id);
      if (rules.reasonMode === 'REQUIRED' && (!reasonText || reasonText.length < 2)) throw new BadRequestException('A reason for the cancellation is required');
      const assessed = await assessCancel(tx, current, sub.timezone, rules);
      if (assessed.breaks.length > 0) {
        if (!hasPermission(staff, 'subscription.cancel.override', sub.homeBranchId)) throw new ConflictException(assessed.breaks[0].message);
        if (!overrideReason) throw new ConflictException(`${assessed.breaks[0].message}. Write an override reason to cancel anyway`);
      }
      const overridden = assessed.breaks.map((b) => b.rule);
      const row = await tx.subscriptionCancelRequest.create({
        data: {
          subscriptionId: id,
          memberId: sub.memberId,
          branchId: sub.homeBranchId,
          status: rules.approvalFirstStep ? 'PENDING_FIRST' : 'PENDING_FINAL',
          reason: reasonText ?? null,
          overrideReason: overridden.length > 0 ? overrideReason ?? null : null,
          overriddenRules: overridden,
          estimatedCredit: assessed.credit,
          estimatedFee: assessed.fee,
          currency: current.currency,
          requestedById: staff.userId,
        },
        include: REQUEST_INCLUDE,
      });
      await this.audit.record({
        action: 'SUBSCRIPTION_CANCEL_REQUESTED', entity: 'member', entityId: sub.memberId, branchId: sub.homeBranchId,
        data: {
          requestId: row.id, subscriptionId: id, status: row.status, reason: row.reason,
          estimatedCredit: fmt(row.estimatedCredit), estimatedFee: fmt(row.estimatedFee),
          ...(overridden.length > 0 ? { overriddenRules: overridden, overrideReason: row.overrideReason } : {}),
        },
      }, tx);
      return requestView(row);
    }, TX);
  }

  // The first approval moves the request on; the final approval cancels the subscription.
  async approve(staff: StaffContext, requestId: string): Promise<CancelRequestResponse> {
    const found = await this.visibleRequest(staff, requestId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, found.memberId);
      const row = await this.lockRequest(tx, requestId);
      const may = this.decisionFor(staff, row);
      if (!may.approve) throw this.notAllowed(staff, row, 'approve');

      if (row.status === 'PENDING_FIRST') {
        const moved = await tx.subscriptionCancelRequest.update({
          where: { id: row.id },
          data: { status: 'PENDING_FINAL', firstApprovedById: staff.userId, firstApprovedAt: new Date() },
          include: REQUEST_INCLUDE,
        });
        await this.audit.record({
          action: 'SUBSCRIPTION_CANCEL_FIRST_APPROVED', entity: 'member', entityId: row.memberId, branchId: row.branchId,
          data: { requestId: row.id, subscriptionId: row.subscriptionId },
        }, tx);
        return requestView(moved);
      }

      // A subscription that ended another way meanwhile (a transfer, say) has nothing left to cancel.
      const current = await tx.subscription.findUniqueOrThrow({ where: { id: row.subscriptionId }, select: { status: true } });
      if (current.status === 'CANCELLED') {
        const closed = await tx.subscriptionCancelRequest.update({
          where: { id: row.id },
          data: { status: 'CANCELLED', decidedById: staff.userId, decidedAt: new Date(), decisionNote: 'الاشتراك لم يعد قائماً عند الموافقة' },
          include: REQUEST_INCLUDE,
        });
        return requestView(closed);
      }

      const member = await tx.member.findUniqueOrThrow({ where: { id: row.memberId }, select: { homeBranch: { select: { timezone: true } } } });
      const done = await this.subs.cancelWithin(
        tx, staff, row.subscriptionId,
        { memberId: row.memberId, homeBranchId: row.branchId, tz: member.homeBranch.timezone },
        { reason: row.reason ?? undefined, overrideReason: row.overrideReason ?? undefined },
        { preApproved: row.overriddenRules, requestId: row.id },
      );
      const approved = await tx.subscriptionCancelRequest.update({
        where: { id: row.id },
        data: { status: 'APPROVED', decidedById: staff.userId, decidedAt: new Date() },
        include: REQUEST_INCLUDE,
      });
      return requestView(approved, { credit: fmt(done.credit), fee: fmt(done.fee), refund: done.refund });
    }, TX);
  }

  async reject(staff: StaffContext, requestId: string, note: string): Promise<CancelRequestResponse> {
    return this.close(staff, requestId, 'reject', note.trim());
  }

  async withdraw(staff: StaffContext, requestId: string): Promise<CancelRequestResponse> {
    return this.close(staff, requestId, 'cancel', null);
  }

  private async close(staff: StaffContext, requestId: string, act: 'reject' | 'cancel', note: string | null): Promise<CancelRequestResponse> {
    if (act === 'reject' && (!note || note.length < 3)) throw new BadRequestException('Write why the request is rejected');
    const found = await this.visibleRequest(staff, requestId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockMember(tx, found.memberId);
      const row = await this.lockRequest(tx, requestId);
      const may = this.decisionFor(staff, row);
      if (!may[act]) throw this.notAllowed(staff, row, act);
      const closed = await tx.subscriptionCancelRequest.update({
        where: { id: row.id },
        data: { status: act === 'reject' ? 'REJECTED' : 'CANCELLED', decidedById: staff.userId, decidedAt: new Date(), decisionNote: note },
        include: REQUEST_INCLUDE,
      });
      await this.audit.record({
        action: act === 'reject' ? 'SUBSCRIPTION_CANCEL_REJECTED' : 'SUBSCRIPTION_CANCEL_REQUEST_WITHDRAWN',
        entity: 'member', entityId: row.memberId, branchId: row.branchId,
        data: { requestId: row.id, subscriptionId: row.subscriptionId, note },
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
      canApproveFirst: hasPermission(staff, 'subscription.cancel.approve_first', row.branchId),
      canApproveFinal: hasPermission(staff, 'subscription.cancel.approve', row.branchId),
    });
  }

  private notAllowed(staff: StaffContext, row: RequestRow, act: 'approve' | 'reject' | 'cancel') {
    if (!PENDING.includes(row.status as CancelRequestStatus)) return new ConflictException(`The request is already ${row.status}`);
    if (act !== 'cancel' && row.requestedById === staff.userId) return new ForbiddenException('Nobody approves or rejects their own cancel request');
    if (act === 'approve' && row.firstApprovedById === staff.userId) return new ForbiddenException('The final approval comes from someone other than the first approver');
    const needed = row.status === 'PENDING_FIRST' && act !== 'cancel' ? 'subscription.cancel.approve_first' : 'subscription.cancel.approve';
    return new ForbiddenException(`This step needs ${needed}`);
  }

  private async subscriptionOf(staff: StaffContext, id: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id },
      select: { memberId: true, member: { select: { homeBranchId: true, homeBranch: { select: { timezone: true } } } } },
    });
    if (!sub || !canAccessBranch(staff, sub.member.homeBranchId)) throw new NotFoundException();
    if (!hasPermission(staff, 'subscription.cancel', sub.member.homeBranchId)) throw new ForbiddenException('Cancelling a subscription needs subscription.cancel');
    return { memberId: sub.memberId, homeBranchId: sub.member.homeBranchId, timezone: sub.member.homeBranch.timezone };
  }

  private async visibleRequest(staff: StaffContext, requestId: string) {
    const found = await this.prisma.subscriptionCancelRequest.findUnique({ where: { id: requestId }, select: { memberId: true, branchId: true } });
    if (!found || !canAccessBranch(staff, found.branchId)) throw new NotFoundException();
    return found;
  }

  private async lockMember(tx: Tx, memberId: string) {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "members" WHERE "id" = CAST(${memberId} AS uuid) FOR UPDATE`);
  }

  private async lockRequest(tx: Tx, requestId: string): Promise<RequestRow> {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "subscription_cancel_requests" WHERE "id" = CAST(${requestId} AS uuid) FOR UPDATE`);
    const row = await tx.subscriptionCancelRequest.findUnique({ where: { id: requestId }, include: REQUEST_INCLUDE });
    if (!row) throw new NotFoundException();
    return row;
  }

  // One request waits per subscription.
  private async refusePending(tx: Tx, subscriptionId: string) {
    const waiting = await tx.subscriptionCancelRequest.findFirst({ where: { subscriptionId, status: { in: PENDING } }, select: { id: true } });
    if (waiting) throw new ConflictException('A cancel request for this subscription is waiting for approval');
  }
}
