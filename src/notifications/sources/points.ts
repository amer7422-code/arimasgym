import { fromDbDate, todayIn } from "../../common/dates";
import { employeesAt } from "../../hr/shifts.service";
import { monthSpan, shiftMonth } from "../../targets/targets.rules";
import {
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// POINTS-01: the reader's own badges and the month that is complete. They come with the alerts of the reviews: both are what
// the club says about one's month, and one switch in Roles covers them.

/** How long a new badge, and the month before, are shown. */
const DAYS = 7;

export const ownPointsSource: NotificationSource = {
  id: "points.own",
  receiveKind: "reviews",
  screen: "hr.points.own",
  keyPattern: `points\\.(?:given:${UUID_PATTERN}|month:${UUID_PATTERN}:\\d{4}-\\d{2})`,
  async collect({ prisma, now, branches, readerId }) {
    const given = await prisma.staffPointAward.findMany({
      where: {
        branchId: { in: branches.map((branch) => branch.id) },
        employeeProfile: { userId: readerId },
        cancelledAt: null,
        givenAt: { gte: new Date(now.getTime() - DAYS * 86_400_000) },
      },
      select: { id: true, branchId: true, month: true, givenAt: true, points: true },
      orderBy: { givenAt: "desc" },
      take: 10,
    });
    const items = given.flatMap((row): NotificationCard[] => {
      const branch = branches.find((one) => one.id === row.branchId);
      if (!branch) return [];
      return [
        {
          key: `points.given:${row.id}`,
          kind: "points.given",
          category: "team",
          branchId: branch.id,
          branchName: branch.name,
          at: row.givenAt.toISOString(),
          count: row.points,
          month: fromDbDate(row.month).slice(0, 7),
        },
      ];
    });
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      if (Number(today.slice(8, 10)) > DAYS) continue;
      const month = shiftMonth(today.slice(0, 7), -1);
      const { from, to } = monthSpan(month);
      const rules = await prisma.staffPointRules.findFirst({
        where: { month: { lte: new Date(`${from}T00:00:00.000Z`) } },
        orderBy: { month: "desc" },
        select: { isActive: true },
      });
      if (!rules?.isActive) continue;
      const people = await employeesAt(prisma, branch.id, from, to);
      if (!people.some((person) => person.userId === readerId)) continue;
      items.push({
        key: `points.month:${branch.id}:${month}`,
        kind: "points.month",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`).toISOString(),
        month,
      });
    }
    return items;
  },
};
