import { MS_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// EXP-01: per branch, how many expenses wait for approval. One card per branch, keyed by its newest request, so a new
// request raises it again. Only holders of expense.approve in that branch receive it.
export const expensesPendingSource: NotificationSource = {
  id: 'expenses.approval_pending',
  receiveKind: 'expenses',
  screen: 'expense.approve',
  keyPattern: `expenses\\.approval_pending:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches }) {
    const items: NotificationCard[] = [];
    if (branches.length === 0) return items;
    const groups = await prisma.expense.groupBy({
      by: ['branchId'],
      where: { status: 'PENDING', branchId: { in: branches.map((b) => b.id) } },
      _count: { _all: true },
      _max: { requestedAt: true },
    });
    for (const group of groups) {
      const branch = branches.find((b) => b.id === group.branchId);
      const newest = group._max.requestedAt;
      if (!branch || !newest) continue;
      items.push({
        key: `expenses.approval_pending:${branch.id}:${newest.getTime()}`, kind: 'expenses.approval_pending', category: 'team',
        branchId: branch.id, branchName: branch.name, at: newest.toISOString(), count: group._count._all,
      });
    }
    return items;
  },
};
