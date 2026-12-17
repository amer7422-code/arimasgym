import { localMidnightUtc, todayIn } from '../../common/dates';
import { UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// A cash drawer opened on an earlier day and not closed yet; one card per drawer, with who opened it.
export const cashLeftOpenSource: NotificationSource = {
  id: 'cash.session_left_open',
  receiveKind: 'cash',
  screen: 'cash.session',
  keyPattern: `cash\\.session_left_open:${UUID_PATTERN}`,
  async collect({ prisma, now, branches }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const rows = await prisma.cashSession.findMany({
        where: { branchId: branch.id, closedAt: null, openedAt: { lt: localMidnightUtc(todayIn(branch.timezone, now), branch.timezone) } },
        select: { id: true, openedAt: true, openedById: true },
        orderBy: { openedAt: 'asc' },
      });
      if (rows.length === 0) continue;
      const openers = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.openedById) } }, select: { id: true, fullName: true } });
      for (const row of rows) {
        const staffName = openers.find((u) => u.id === row.openedById)?.fullName;
        items.push({
          key: `cash.session_left_open:${row.id}`, kind: 'cash.session_left_open', category: 'team',
          branchId: branch.id, branchName: branch.name, at: row.openedAt.toISOString(), ...(staffName ? { staffName } : {}),
        });
      }
    }
    return items;
  },
};
