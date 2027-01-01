import { fromDbDate, toDbDate, todayIn } from "../../common/dates";
import { employeesAt } from "../../hr/shifts.service";
import { monthSpan, shiftMonth } from "../../targets/targets.rules";
import {
  MS_PATTERN,
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// REVIEWS-01: monthly reviews of the team. The bell says that there is one, never its score or its words.

/** Reviews of the month before are asked for in the first days of the next one. */
const FIRST_DAYS = 10;
/** How long an employee's answer to their review is shown. */
const REPLY_DAYS = 7;

const monthDate = (month: string) => toDbDate(`${month}-01`);

/** The reader's own reviews that are shared and that they have not confirmed. */
export const ownReviewSource: NotificationSource = {
  id: "reviews.own",
  receiveKind: "reviews",
  screen: "hr.reviews.own",
  keyPattern: `reviews\\.shared:${UUID_PATTERN}:${MS_PATTERN}`,
  async collect({ prisma, branches, readerId }) {
    const rows = await prisma.staffReview.findMany({
      where: {
        branchId: { in: branches.map((branch) => branch.id) },
        employeeProfile: { userId: readerId },
        status: "SHARED",
        acknowledgedAt: null,
      },
      select: { id: true, branchId: true, month: true, sharedAt: true },
      orderBy: { month: "desc" },
      take: 12,
    });
    return rows.flatMap((row): NotificationCard[] => {
      const branch = branches.find((one) => one.id === row.branchId);
      if (!branch || !row.sharedAt) return [];
      return [
        {
          key: `reviews.shared:${row.id}:${row.sharedAt.getTime()}`,
          kind: "reviews.shared",
          category: "team",
          branchId: branch.id,
          branchName: branch.name,
          at: row.sharedAt.toISOString(),
          month: fromDbDate(row.month).slice(0, 7),
        },
      ];
    });
  },
};

/** For whoever writes them: how many of last month's are not shared, and what employees answered. */
export const branchReviewsSource: NotificationSource = {
  id: "reviews.branch",
  receiveKind: "reviews",
  screen: "hr.reviews.write",
  keyPattern: `reviews\\.(?:missing:${UUID_PATTERN}:\\d{4}-\\d{2}|replied:${UUID_PATTERN}:${MS_PATTERN})`,
  async collect({ prisma, now, branches, readerId }) {
    const items: NotificationCard[] = [];
    const since = new Date(now.getTime() - REPLY_DAYS * 86_400_000);
    for (const branch of branches) {
      const replies = await prisma.staffReview.aggregate({
        where: {
          branchId: branch.id,
          acknowledgedAt: { gte: since },
          employeeReply: { not: null },
          employeeProfile: { userId: { not: readerId } },
        },
        _count: { _all: true },
        _max: { acknowledgedAt: true },
      });
      const newest = replies._max.acknowledgedAt;
      if (newest)
        items.push({
          key: `reviews.replied:${branch.id}:${newest.getTime()}`,
          kind: "reviews.replied",
          category: "team",
          branchId: branch.id,
          branchName: branch.name,
          at: newest.toISOString(),
          count: replies._count._all,
        });

      const today = todayIn(branch.timezone, now);
      if (Number(today.slice(8, 10)) > FIRST_DAYS) continue;
      // Only where the branch reviews its team already, so a club that does not is never asked to.
      const used = await prisma.staffReview.count({
        where: { branchId: branch.id },
      });
      if (used === 0) continue;
      const month = shiftMonth(today.slice(0, 7), -1);
      const { from, to } = monthSpan(month);
      const [people, shared] = await Promise.all([
        employeesAt(prisma, branch.id, from, to),
        prisma.staffReview.findMany({
          where: {
            branchId: branch.id,
            month: monthDate(month),
            status: "SHARED",
          },
          select: { employeeProfileId: true },
        }),
      ]);
      const done = new Set(shared.map((row) => row.employeeProfileId));
      // Nobody writes their own.
      const left = people.filter(
        (person) =>
          person.userId !== readerId && !done.has(person.employeeProfileId),
      ).length;
      if (left === 0) continue;
      items.push({
        key: `reviews.missing:${branch.id}:${month}`,
        kind: "reviews.missing",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: monthDate(today.slice(0, 7)).toISOString(),
        count: left,
        month,
      });
    }
    return items;
  },
};
