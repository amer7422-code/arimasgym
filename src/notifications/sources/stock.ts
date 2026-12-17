import { lowStockProductIdsIn } from '../../catalog/inventory.service';
import { todayIn } from '../../common/dates';
import { DAY_PATTERN, UUID_PATTERN, type NotificationCard, type NotificationSource } from './types';

// NOTIF-HUB-01: products of a branch that are out of stock or at or under their low-stock level, counted the same
// way as the store's low-stock list. One card per branch and day while any remain.
export const lowStockSource: NotificationSource = {
  id: 'stock.low',
  receiveKind: 'stock',
  screen: 'stock.read',
  keyPattern: `stock\\.low:${UUID_PATTERN}:${DAY_PATTERN}`,
  async collect({ prisma, now, branches }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const ids = await lowStockProductIdsIn(prisma, branch.id);
      if (ids.length === 0) continue;
      const out = (await lowStockProductIdsIn(prisma, branch.id, 'OUT')).length;
      const today = todayIn(branch.timezone, now);
      items.push({
        key: `stock.low:${branch.id}:${today}`, kind: 'stock.low', category: 'store',
        branchId: branch.id, branchName: branch.name, at: now.toISOString(), count: ids.length, outCount: out,
      });
    }
    return items;
  },
};
