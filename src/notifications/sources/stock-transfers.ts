import {
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// INV-01: goods on their way to a branch. One card per receiving branch, keyed by its newest transfer, so another one
// raises it again. It opens the inventory page, where the branch receives them.
export const incomingTransfersSource: NotificationSource = {
  id: "stock.transfer_incoming",
  receiveKind: "stock",
  screen: "stock.transfer",
  keyPattern: `stock\\.transfer_incoming:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches }) {
    const items: NotificationCard[] = [];
    if (branches.length === 0) return items;
    const groups = await prisma.stockTransfer.groupBy({
      by: ["toBranchId"],
      where: { status: "SENT", toBranchId: { in: branches.map((b) => b.id) } },
      _count: { _all: true },
      _max: { sentAt: true },
    });
    for (const group of groups) {
      const branch = branches.find((b) => b.id === group.toBranchId);
      const newest = group._max.sentAt;
      if (!branch || !newest) continue;
      items.push({
        key: `stock.transfer_incoming:${branch.id}:${newest.getTime()}`,
        kind: "stock.transfer_incoming",
        category: "store",
        branchId: branch.id,
        branchName: branch.name,
        at: newest.toISOString(),
        count: group._count._all,
      });
    }
    return items;
  },
};
