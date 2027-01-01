import {
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// ACC-02: per branch, how many manual journals wait for approval. One card per branch, keyed by its newest request, so a new
// journal raises it again. Only holders of accounting.journal.approve in that branch receive it.
export const journalsWaitingSource: NotificationSource = {
  id: "accounting.journal_waiting",
  receiveKind: "accounting",
  screen: "accounting.journal.approve",
  keyPattern: `accounting\\.journal_waiting:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches }) {
    const items: NotificationCard[] = [];
    if (branches.length === 0) return items;
    const groups = await prisma.manualJournal.groupBy({
      by: ["branchId"],
      where: {
        status: "PENDING",
        branchId: { in: branches.map((branch) => branch.id) },
      },
      _count: { _all: true },
      _max: { requestedAt: true },
    });
    for (const group of groups) {
      const branch = branches.find((row) => row.id === group.branchId);
      const newest = group._max.requestedAt;
      if (!branch || !newest) continue;
      items.push({
        key: `accounting.journal_waiting:${branch.id}:${newest.getTime()}`,
        kind: "accounting.journal_waiting",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: newest.toISOString(),
        count: group._count._all,
      });
    }
    return items;
  },
};
