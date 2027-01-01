import type { Prisma } from "@prisma/client";
import { liveSwaps } from "../../hr/requests/shift-requests.common";
import {
  MS_PATTERN,
  UUID_PATTERN,
  type BranchRow,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// SHIFT-SWAP-01: shift swaps and time permits. The bell says how many, never who is away or why.

const ANSWER_DAYS = 3;

// A person with no account is somebody else too, and a plain "not" would leave them out.
const notReader = (readerId: string): Prisma.EmployeeProfileWhereInput => ({
  OR: [{ userId: null }, { userId: { not: readerId } }],
});

function card(
  branch: BranchRow,
  kind: NotificationCard["kind"],
  newest: Date | null | undefined,
  count: number,
): NotificationCard[] {
  if (!newest || count === 0) return [];
  return [
    {
      key: `${kind}:${branch.id}:${newest.getTime()}`,
      kind,
      category: "team",
      branchId: branch.id,
      branchName: branch.name,
      at: newest.toISOString(),
      count,
    },
  ];
}

/** The reader's own: a colleague asks them for a swap, and what was answered to them in the last days. */
export const ownShiftRequestsSource: NotificationSource = {
  id: "shifts.own",
  receiveKind: "shifts",
  screen: "hr.requests.create",
  keyPattern: `shifts\\.(?:asked|answered):${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, now, branches, readerId }) {
    const since = new Date(now.getTime() - ANSWER_DAYS * 86_400_000);
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const [asked, declined, decidedSwaps, decidedPermits] = await Promise.all(
        [
          prisma.shiftSwapRequest.aggregate({
            where: {
              ...liveSwaps(now),
              branchId: branch.id,
              status: "WAITING_COLLEAGUE",
              colleague: { userId: readerId },
            },
            _count: { _all: true },
            _max: { createdAt: true },
          }),
          prisma.shiftSwapRequest.aggregate({
            where: {
              branchId: branch.id,
              status: "DECLINED",
              answeredAt: { gte: since },
              requester: { userId: readerId },
            },
            _count: { _all: true },
            _max: { answeredAt: true },
          }),
          // Both people are told: an approved swap changes the plan of each.
          prisma.shiftSwapRequest.aggregate({
            where: {
              branchId: branch.id,
              status: { in: ["APPROVED", "REJECTED"] },
              decidedAt: { gte: since },
              OR: [
                { requester: { userId: readerId } },
                { colleague: { userId: readerId } },
              ],
            },
            _count: { _all: true },
            _max: { decidedAt: true },
          }),
          prisma.timePermit.aggregate({
            where: {
              branchId: branch.id,
              status: { in: ["APPROVED", "REJECTED"] },
              decidedAt: { gte: since },
              employeeProfile: { userId: readerId },
            },
            _count: { _all: true },
            _max: { decidedAt: true },
          }),
        ],
      );
      const answers = [
        declined._max.answeredAt,
        decidedSwaps._max.decidedAt,
        decidedPermits._max.decidedAt,
      ].filter((at): at is Date => at !== null);
      const newest = answers.sort((a, b) => b.getTime() - a.getTime())[0];
      items.push(
        ...card(
          branch,
          "shifts.asked",
          asked._max.createdAt,
          asked._count._all,
        ),
        ...card(
          branch,
          "shifts.answered",
          newest,
          declined._count._all +
            decidedSwaps._count._all +
            decidedPermits._count._all,
        ),
      );
    }
    return items;
  },
};

/** Swaps both people agreed on, waiting for a manager who is neither of them. */
export const swapsWaitingSource: NotificationSource = {
  id: "shifts.swaps",
  receiveKind: "shifts",
  screen: "hr.swaps.approve",
  keyPattern: `shifts\\.swap_waiting:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, now, branches, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const found = await prisma.shiftSwapRequest.aggregate({
        where: {
          ...liveSwaps(now),
          branchId: branch.id,
          status: "WAITING_MANAGER",
          requester: notReader(readerId),
          colleague: notReader(readerId),
        },
        _count: { _all: true },
        _max: { answeredAt: true },
      });
      items.push(
        ...card(
          branch,
          "shifts.swap_waiting",
          found._max.answeredAt,
          found._count._all,
        ),
      );
    }
    return items;
  },
};

/** Permits waiting for a manager, except the reader's own. */
export const permitsWaitingSource: NotificationSource = {
  id: "shifts.permits",
  receiveKind: "shifts",
  screen: "hr.permits.approve",
  keyPattern: `shifts\\.permit_waiting:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const found = await prisma.timePermit.aggregate({
        where: {
          branchId: branch.id,
          status: "PENDING",
          employeeProfile: notReader(readerId),
        },
        _count: { _all: true },
        _max: { createdAt: true },
      });
      items.push(
        ...card(
          branch,
          "shifts.permit_waiting",
          found._max.createdAt,
          found._count._all,
        ),
      );
    }
    return items;
  },
};
