import { MS_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// SUB-TRANSFER-02: transfer requests waiting for approval. Two sources, one per step, so each card reaches only the
// people who hold that step's approval in the giver's branch. A card opens the giver's profile, where the request is
// approved or rejected; it is keyed by the request and the time it reached that step.
async function pending(
  ctx: Parameters<NotificationSource['collect']>[0],
  status: 'PENDING_FIRST' | 'PENDING_FINAL',
  kind: 'subscriptions.transfer_first_pending' | 'subscriptions.transfer_pending',
): Promise<NotificationCard[]> {
  const { prisma, branches, truncation } = ctx;
  if (branches.length === 0) return [];
  const limit = 50;
  const rows = await prisma.subscriptionTransferRequest.findMany({
    where: { status, branchId: { in: branches.map((b) => b.id) } },
    select: {
      id: true, branchId: true, requestedAt: true, firstApprovedAt: true,
      fromMember: { select: { id: true, fullName: true } },
      toMember: { select: { fullName: true } },
      subscription: { select: { plan: { select: { name: true } } } },
    },
    orderBy: { requestedAt: 'asc' },
    take: limit + 1,
  });
  if (rows.length > limit) truncation.value = true;
  const names = new Map(branches.map((b) => [b.id, b.name]));
  return rows.slice(0, limit).map((row): NotificationCard => {
    const since = status === 'PENDING_FINAL' && row.firstApprovedAt ? row.firstApprovedAt : row.requestedAt;
    return {
      key: `${kind}:${row.id}:${since.getTime()}`, kind, category: 'subscriptions',
      branchId: row.branchId, branchName: names.get(row.branchId) ?? null, at: since.toISOString(),
      memberId: row.fromMember.id, memberName: row.fromMember.fullName, toMemberName: row.toMember.fullName,
      planName: row.subscription.plan.name,
    };
  });
}

export const transferFirstPendingSource: NotificationSource = {
  id: 'subscriptions.transfer_first_pending',
  receiveKind: 'subscriptions',
  screen: 'subscription.transfer.approve_first',
  keyPattern: `subscriptions\\.transfer_first_pending:${UUID_PATTERN}:${MS_PATTERN}`,
  collect: (ctx) => pending(ctx, 'PENDING_FIRST', 'subscriptions.transfer_first_pending'),
};

export const transferPendingSource: NotificationSource = {
  id: 'subscriptions.transfer_pending',
  receiveKind: 'subscriptions',
  screen: 'subscription.transfer.approve',
  keyPattern: `subscriptions\\.transfer_pending:${UUID_PATTERN}:${MS_PATTERN}`,
  collect: (ctx) => pending(ctx, 'PENDING_FINAL', 'subscriptions.transfer_pending'),
};
