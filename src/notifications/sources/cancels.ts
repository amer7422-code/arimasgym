import {
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from './types';

// SUB-CANCEL-02: cancel requests waiting for approval. Two sources, one per step, so each card reaches only the
// people who hold that step's approval in the member's branch. A card opens the member's profile, where the request
// is approved or rejected (or the approvals center); it is keyed by the request and the time it reached that step.
async function pending(
  ctx: Parameters<NotificationSource['collect']>[0],
  status: 'PENDING_FIRST' | 'PENDING_FINAL',
  kind: 'subscriptions.cancel_first_pending' | 'subscriptions.cancel_pending',
): Promise<NotificationCard[]> {
  const { prisma, branches, truncation } = ctx;
  if (branches.length === 0) return [];
  const limit = 50;
  const rows = await prisma.subscriptionCancelRequest.findMany({
    where: { status, branchId: { in: branches.map((b) => b.id) } },
    select: {
      id: true,
      branchId: true,
      requestedAt: true,
      firstApprovedAt: true,
      member: { select: { id: true, fullName: true } },
      subscription: { select: { plan: { select: { name: true } } } },
    },
    orderBy: { requestedAt: 'asc' },
    take: limit + 1,
  });
  if (rows.length > limit) truncation.value = true;
  const names = new Map(branches.map((b) => [b.id, b.name]));
  return rows.slice(0, limit).map((row): NotificationCard => {
    const since =
      status === 'PENDING_FINAL' && row.firstApprovedAt
        ? row.firstApprovedAt
        : row.requestedAt;
    return {
      key: `${kind}:${row.id}:${since.getTime()}`,
      kind,
      category: 'subscriptions',
      branchId: row.branchId,
      branchName: names.get(row.branchId) ?? null,
      at: since.toISOString(),
      memberId: row.member.id,
      memberName: row.member.fullName,
      planName: row.subscription.plan.name,
    };
  });
}

export const cancelFirstPendingSource: NotificationSource = {
  id: 'subscriptions.cancel_first_pending',
  receiveKind: 'subscriptions',
  screen: 'subscription.cancel.approve_first',
  keyPattern: `subscriptions\\.cancel_first_pending:${UUID_PATTERN}:${MS_PATTERN}`,
  collect: (ctx) =>
    pending(ctx, 'PENDING_FIRST', 'subscriptions.cancel_first_pending'),
};

export const cancelPendingSource: NotificationSource = {
  id: 'subscriptions.cancel_pending',
  receiveKind: 'subscriptions',
  screen: 'subscription.cancel.approve',
  keyPattern: `subscriptions\\.cancel_pending:${UUID_PATTERN}:${MS_PATTERN}`,
  collect: (ctx) =>
    pending(ctx, 'PENDING_FINAL', 'subscriptions.cancel_pending'),
};
