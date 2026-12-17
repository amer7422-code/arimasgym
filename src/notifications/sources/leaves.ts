import { MS_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// HR-LEAVES-04: per branch, leave requests waiting for a decision, keyed by the newest one so a new request makes
// the alert unread again.
export const leaveRequestsSource: NotificationSource = {
  id: 'leaves',
  receiveKind: 'leaves',
  screen: 'hr.leaves.read',
  keyPattern: `leaves\\.request_pending:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const [count, newest] = await Promise.all([
        prisma.leaveRequest.count({ where: { branchId: branch.id, status: 'PENDING' } }),
        prisma.leaveRequest.findFirst({ where: { branchId: branch.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
      ]);
      if (count > 0 && newest) {
        items.push({
          key: `leaves.request_pending:${branch.id}:${newest.createdAt.getTime()}`, kind: 'leaves.request_pending', category: 'team',
          branchId: branch.id, branchName: branch.name, at: newest.createdAt.toISOString(), count,
        });
      }
    }
    return items;
  },
};
