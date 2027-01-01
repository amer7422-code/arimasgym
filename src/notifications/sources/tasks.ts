import { fromDbDate, todayIn, toDbDate } from "../../common/dates";
import {
  DAY_PATTERN,
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// TASKS-01: team tasks. The bell says how many, never the words of a task.
const OPEN = { in: ["TODO", "IN_PROGRESS"] };

/** The reader's own: what somebody else gave them, keyed by the latest, and what is due by today, once a day. */
export const ownTasksSource: NotificationSource = {
  id: "tasks.own",
  receiveKind: "tasks",
  screen: "task.create",
  keyPattern: `tasks\\.(?:assigned:${UUID_PATTERN}:${MS_PATTERN}|due:${UUID_PATTERN}:${DAY_PATTERN})`,
  async collect({ prisma, branches, now, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const mine = {
        branchId: branch.id,
        status: OPEN,
        assignedToId: readerId,
      };
      // The next one of a repeating task is not news; its day brings it back.
      const given = {
        ...mine,
        createdById: { not: readerId },
        previousId: null,
      };
      const due = { ...mine, dueOn: { lte: toDbDate(today) } };
      const [latest, urgent, waiting, late] = await Promise.all([
        prisma.staffTask.aggregate({
          where: given,
          _count: { _all: true },
          _max: { assignedAt: true },
        }),
        prisma.staffTask.count({ where: { ...given, priority: "URGENT" } }),
        prisma.staffTask.count({ where: due }),
        prisma.staffTask.count({
          where: { ...mine, dueOn: { lt: toDbDate(today) } },
        }),
      ]);
      const here = {
        category: "team" as const,
        branchId: branch.id,
        branchName: branch.name,
      };
      if (waiting > 0)
        items.push({
          ...here,
          key: `tasks.due:${branch.id}:${today}`,
          kind: "tasks.due",
          at: toDbDate(today).toISOString(),
          count: waiting,
          ...(late > 0 ? { lateCount: late } : {}),
        });
      if (latest._max.assignedAt)
        items.push({
          ...here,
          key: `tasks.assigned:${branch.id}:${latest._max.assignedAt.getTime()}`,
          kind: "tasks.assigned",
          at: latest._max.assignedAt.toISOString(),
          count: latest._count._all,
          ...(urgent > 0 ? { urgentCount: urgent } : {}),
        });
    }
    return items;
  },
};

/** What passed its day at the branch, for whoever sees all its tasks. The reader's own are in their own card. */
export const branchTasksSource: NotificationSource = {
  id: "tasks.branch",
  receiveKind: "tasks",
  screen: "task.read",
  keyPattern: `tasks\\.overdue:${UUID_PATTERN}:${DAY_PATTERN}`,
  async collect({ prisma, branches, now, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const late = {
        branchId: branch.id,
        status: OPEN,
        dueOn: { lt: toDbDate(todayIn(branch.timezone, now)) },
        OR: [{ assignedToId: null }, { assignedToId: { not: readerId } }],
      };
      const [found, urgent] = await Promise.all([
        prisma.staffTask.aggregate({
          where: late,
          _count: { _all: true },
          _max: { dueOn: true },
        }),
        prisma.staffTask.count({ where: { ...late, priority: "URGENT" } }),
      ]);
      const latest = found._max.dueOn;
      if (!latest) continue;
      items.push({
        key: `tasks.overdue:${branch.id}:${fromDbDate(latest)}`,
        kind: "tasks.overdue",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: latest.toISOString(),
        count: found._count._all,
        ...(urgent > 0 ? { urgentCount: urgent } : {}),
      });
    }
    return items;
  },
};
