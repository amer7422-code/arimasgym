import { ForbiddenException, Injectable } from "@nestjs/common";
import { assertBranch, type StaffContext } from "../auth/staff-scope";
import {
  addDays,
  fromDbDate,
  localMidnightUtc,
  todayIn,
} from "../common/dates";
import { names, openBranch } from "../feedback/feedback.common";
import { PrismaService } from "../prisma/prisma.service";
import { readerAt, seesBranch, taskStaff } from "./tasks.common";
import type { TaskCounts, TaskFiguresResponse } from "./tasks.response";
import { OPEN_STATUSES, TEAM_DAYS } from "./tasks.rules";

// TASKS-01: the figures above the list, one's own or the branch's, and the comparison of the team.
@Injectable()
export class TaskFiguresService {
  constructor(private readonly prisma: PrismaService) {}

  async figures(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<TaskFiguresResponse> {
    assertBranch(actor, branchId);
    const reader = readerAt(actor, branchId);
    const all = seesBranch(reader);
    if (!all && !reader.create)
      throw new ForbiddenException(
        "Team tasks are not in your role at this branch",
      );
    const { timezone } = await openBranch(this.prisma, branchId);
    const today = todayIn(timezone, now);
    const since = (days: number) =>
      localMidnightUtc(addDays(today, 1 - days), timezone);
    const whose = { branchId, ...(all ? {} : { assignedToId: actor.userId }) };
    const [open, done] = await Promise.all([
      this.prisma.staffTask.findMany({
        where: { ...whose, status: { in: OPEN_STATUSES } },
        select: { assignedToId: true, dueOn: true },
      }),
      this.prisma.staffTask.findMany({
        where: {
          ...whose,
          status: "DONE",
          closedAt: { gte: since(TEAM_DAYS) },
        },
        select: { assignedToId: true, dueOn: true, closedAt: true },
      }),
    ]);
    const openRows = open.map((row) => ({
      who: row.assignedToId,
      dueOn: row.dueOn ? fromDbDate(row.dueOn) : null,
    }));
    const doneRows = done.flatMap((row) =>
      row.closedAt === null
        ? []
        : [
            {
              who: row.assignedToId,
              dueOn: row.dueOn ? fromDbDate(row.dueOn) : null,
              closedAt: row.closedAt,
            },
          ],
    );
    const week = since(7);
    const counts = (
      mine: (row: { who: string | null }) => boolean,
    ): TaskCounts => ({
      open: openRows.filter(mine).length,
      dueToday: openRows.filter((r) => mine(r) && r.dueOn === today).length,
      overdue: openRows.filter(
        (r) => mine(r) && r.dueOn !== null && r.dueOn < today,
      ).length,
      doneThisWeek: doneRows.filter((r) => mine(r) && r.closedAt >= week)
        .length,
    });
    const own = counts((row) => row.who === actor.userId);
    if (!all) return { today, mine: own, branch: null, team: [] };

    // Everybody who can be given a task, so who has none shows too, and whoever left with work still open.
    const staff = await taskStaff(this.prisma, branchId);
    const gone = [...openRows, ...doneRows]
      .flatMap((row) => (row.who ? [row.who] : []))
      .filter((id) => !staff.some((one) => one.id === id));
    const name = await names(this.prisma, gone);
    const people = [...staff, ...[...new Set(gone)].map((id) => name(id))];
    return {
      today,
      mine: own,
      branch: {
        ...counts(() => true),
        unassigned: openRows.filter((row) => row.who === null).length,
      },
      team: people
        .map((person) => {
          const finished = doneRows.filter((row) => row.who === person.id);
          const withDay = finished.filter((row) => row.dueOn !== null);
          const { open: left, overdue } = counts(
            (row) => row.who === person.id,
          );
          return {
            id: person.id,
            name: person.name,
            open: left,
            overdue,
            done: finished.length,
            withDay: withDay.length,
            // By the branch's own calendar: finished before midnight of its day.
            onTime: withDay.filter(
              (row) => todayIn(timezone, row.closedAt) <= row.dueOn!,
            ).length,
          };
        })
        .sort(
          (a, b) => b.overdue - a.overdue || b.open - a.open || b.done - a.done,
        ),
    };
  }
}
