import { fromDbDate, todayIn, toDbDate } from "../../common/dates";
import {
  DAY_PATTERN,
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// CARE-01: complaints and suggestions. A case about the reader is never counted for them, so the bell does not tell them
// that one exists.
const OPEN = { in: ["NEW", "IN_PROGRESS"] };
const notAbout = (readerId: string) => ({
  OR: [{ aboutUserId: null }, { aboutUserId: { not: readerId } }],
});

/** Nobody has started them yet, and what passed its day: for whoever sees the branch's list. */
export const branchFeedbackSource: NotificationSource = {
  id: "feedback.branch",
  receiveKind: "feedback",
  screen: "feedback.read",
  keyPattern: `feedback\\.(?:new:${UUID_PATTERN}:${MS_PATTERN}|overdue:${UUID_PATTERN}:${DAY_PATTERN})`,
  async collect({ prisma, branches, now, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const fresh = {
        branchId: branch.id,
        status: "NEW",
        ...notAbout(readerId),
      };
      const late = {
        branchId: branch.id,
        status: OPEN,
        dueOn: { lt: toDbDate(today) },
        ...notAbout(readerId),
      };
      const [found, urgent, overdue, urgentLate] = await Promise.all([
        prisma.memberFeedback.aggregate({
          where: fresh,
          _count: { _all: true },
          _max: { createdAt: true },
        }),
        prisma.memberFeedback.count({
          where: { ...fresh, priority: "URGENT" },
        }),
        prisma.memberFeedback.aggregate({
          where: late,
          _count: { _all: true },
          _max: { dueOn: true },
        }),
        prisma.memberFeedback.count({ where: { ...late, priority: "URGENT" } }),
      ]);
      const here = {
        category: "messages" as const,
        branchId: branch.id,
        branchName: branch.name,
      };
      const newest = found._max.createdAt;
      if (newest)
        items.push({
          ...here,
          key: `feedback.new:${branch.id}:${newest.getTime()}`,
          kind: "feedback.new",
          at: newest.toISOString(),
          count: found._count._all,
          ...(urgent > 0 ? { urgentCount: urgent } : {}),
        });
      if (overdue._max.dueOn)
        items.push({
          ...here,
          key: `feedback.overdue:${branch.id}:${fromDbDate(overdue._max.dueOn)}`,
          kind: "feedback.overdue",
          at: overdue._max.dueOn.toISOString(),
          count: overdue._count._all,
          ...(urgentLate > 0 ? { urgentCount: urgentLate } : {}),
        });
    }
    return items;
  },
};

/** The reader's own: open cases they were given. Keyed by the latest one, so another raises the card again. */
export const assignedFeedbackSource: NotificationSource = {
  id: "feedback.assigned",
  receiveKind: "feedback",
  screen: "feedback.create",
  keyPattern: `feedback\\.assigned:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const where = {
        branchId: branch.id,
        status: OPEN,
        assignedToId: readerId,
      };
      const [mine, urgent] = await Promise.all([
        prisma.memberFeedback.aggregate({
          where,
          _count: { _all: true },
          _max: { assignedAt: true },
        }),
        prisma.memberFeedback.count({
          where: { ...where, priority: "URGENT" },
        }),
      ]);
      const latest = mine._max.assignedAt;
      if (!latest) continue;
      items.push({
        key: `feedback.assigned:${branch.id}:${latest.getTime()}`,
        kind: "feedback.assigned",
        category: "messages",
        branchId: branch.id,
        branchName: branch.name,
        at: latest.toISOString(),
        count: mine._count._all,
        ...(urgent > 0 ? { urgentCount: urgent } : {}),
      });
    }
    return items;
  },
};
