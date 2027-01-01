import { fromDbDate, toDbDate, todayIn } from "../../common/dates";
import {
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// ADV-01: salary advances. The bell never says how much: the page it opens does, to whoever may see it.

/** How long the answer to somebody's own request is shown. */
const ANSWER_DAYS = 7;

const ANSWERS = {
  APPROVED: "advances.approved",
  REJECTED: "advances.rejected",
  PAID: "advances.paid",
} as const;

/** The reader's own advances that were decided or paid in the last days, by somebody else. */
export const ownAdvancesSource: NotificationSource = {
  id: "advances.own",
  receiveKind: "advances",
  screen: "advance.own",
  keyPattern: `advances\\.(?:approved|rejected|paid):${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, now, branches, readerId }) {
    const since = new Date(now.getTime() - ANSWER_DAYS * 86_400_000);
    const rows = await prisma.salaryAdvance.findMany({
      where: {
        branchId: { in: branches.map((branch) => branch.id) },
        employeeProfile: { userId: readerId },
        status: { in: Object.keys(ANSWERS) },
        OR: [{ decidedAt: { gte: since } }, { paidAt: { gte: since } }],
      },
      select: {
        id: true,
        branchId: true,
        month: true,
        status: true,
        decidedAt: true,
        paidAt: true,
      },
      orderBy: { requestedAt: "desc" },
      take: 5,
    });
    return rows.flatMap((row): NotificationCard[] => {
      const branch = branches.find((one) => one.id === row.branchId);
      const at = row.paidAt ?? row.decidedAt;
      if (!branch || !at) return [];
      const kind = ANSWERS[row.status as keyof typeof ANSWERS];
      return [
        {
          key: `${kind}:${row.id}:${at.getTime()}`,
          kind,
          category: "team",
          branchId: branch.id,
          branchName: branch.name,
          at: at.toISOString(),
          month: fromDbDate(row.month).slice(0, 7),
        },
      ];
    });
  },
};

// One card per branch, keyed by its newest request, so a new one raises it again. Nobody decides or pays their own, and a
// request whose month is over waits for nobody.
function waitingSource(
  kind: "advances.waiting" | "advances.to_pay",
  status: "PENDING" | "APPROVED",
  screen: "advance.approve" | "advance.pay",
): NotificationSource {
  return {
    id: kind,
    receiveKind: "advances",
    screen,
    keyPattern: `${kind.replace(".", "\\.")}:${UUID_PATTERN}:${MS_PATTERN}`,
    async collect({ prisma, now, branches, readerId }) {
      const items: NotificationCard[] = [];
      for (const branch of branches) {
        const month = todayIn(branch.timezone, now).slice(0, 7);
        const waiting = await prisma.salaryAdvance.aggregate({
          where: {
            branchId: branch.id,
            status,
            month: toDbDate(`${month}-01`),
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
          key: `${kind}:${branch.id}:${newest.getTime()}`,
          kind,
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
}

export const advancesWaitingSource = waitingSource(
  "advances.waiting",
  "PENDING",
  "advance.approve",
);
export const advancesToPaySource = waitingSource(
  "advances.to_pay",
  "APPROVED",
  "advance.pay",
);
