import { todayIn } from "../../common/dates";
import { waitingOvertime } from "../../pay-extras/overtime-days";
import { monthSpan, shiftMonth } from "../../targets/targets.rules";
import {
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// PAY-EXTRAS-01: overtime and fixed allowances. The bell never says how much they are worth: the page it opens does, to
// whoever may see it. One card per branch, keyed by its newest day or request, so a new one raises it again.

/** How long the answers to somebody's own overtime are shown. */
const ANSWER_DAYS = 7;

/** The reader's own overtime days that a manager decided in the last days. */
export const overtimeDecidedSource: NotificationSource = {
  id: "overtime.decided",
  receiveKind: "overtime",
  screen: "overtime.own",
  keyPattern: `overtime\\.decided:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, now, branches, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const decided = await prisma.overtimeApproval.aggregate({
        where: {
          branchId: branch.id,
          employeeProfile: { userId: readerId },
          decidedAt: {
            gte: new Date(now.getTime() - ANSWER_DAYS * 86_400_000),
          },
        },
        _count: { _all: true },
        _max: { decidedAt: true },
      });
      const newest = decided._max.decidedAt;
      if (!newest) continue;
      items.push({
        key: `overtime.decided:${branch.id}:${newest.getTime()}`,
        kind: "overtime.decided",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: newest.toISOString(),
        count: decided._count._all,
      });
    }
    return items;
  },
};

/** Overtime of this month and the month before that nobody decided, without the reader's own. */
export const overtimeWaitingSource: NotificationSource = {
  id: "overtime.waiting",
  receiveKind: "overtime",
  screen: "overtime.approve",
  keyPattern: `overtime\\.waiting:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, now, branches, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const waiting = (
        await waitingOvertime(
          prisma,
          branch,
          {
            from: monthSpan(shiftMonth(today.slice(0, 7), -1)).from,
            to: today,
          },
          now,
        )
      ).filter((day) => day.employeeUserId !== readerId);
      if (waiting.length === 0) continue;
      const newest = Math.max(...waiting.map((day) => day.to.getTime()));
      items.push({
        key: `overtime.waiting:${branch.id}:${newest}`,
        kind: "overtime.waiting",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: new Date(newest).toISOString(),
        count: waiting.length,
      });
    }
    return items;
  },
};

/** Allowances somebody else wrote, for somebody else: nobody approves their own writing or their own pay. */
export const allowancesWaitingSource: NotificationSource = {
  id: "allowances.waiting",
  receiveKind: "overtime",
  screen: "allowance.approve",
  keyPattern: `allowances\\.waiting:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const waiting = await prisma.employeeAllowance.aggregate({
        where: {
          branchId: branch.id,
          status: "PENDING",
          requestedById: { not: readerId },
          // An employee with no account has no user to compare, so it is named on its own.
          OR: [
            { employeeProfile: { userId: null } },
            { employeeProfile: { userId: { not: readerId } } },
          ],
        },
        _count: { _all: true },
        _max: { requestedAt: true },
      });
      const newest = waiting._max.requestedAt;
      if (!newest) continue;
      items.push({
        key: `allowances.waiting:${branch.id}:${newest.getTime()}`,
        kind: "allowances.waiting",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: newest.toISOString(),
        count: waiting._count._all,
      });
    }
    return items;
  },
};
