import { Injectable } from "@nestjs/common";
import { trainerSessionsDone } from "../../attendance/trainer-sessions.service";
import {
  addDays,
  fromDbDate,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../../common/dates";
import { PrismaService } from "../../prisma/prisma.service";
import { branchSales } from "../../reports/seller-sales";
import {
  monthSpan,
  progressOf,
  soldOf,
  type TargetCounts,
} from "../../targets/targets.rules";
import { OPEN_STATUSES } from "../../team-tasks/tasks.rules";
import { StaffAttendanceService } from "../staff-attendance.service";
import { summarizeAttendance } from "../staff-screens.service";
import type { ReviewFacts } from "./reviews.rules";

// REVIEWS-01: what the app already knows about somebody's month at a branch: attendance, team tasks, the sales target,
// trainer sessions and warnings. Each is counted by the feature that owns it, so a review never says another number than
// that feature's own page. Complaints are left out: nobody learns here of one about themselves.
@Injectable()
export class ReviewFactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attendance: StaffAttendanceService,
  ) {}

  async forMonth(
    branch: { id: string; timezone: string },
    employee: { employeeProfileId: string; userId: string | null },
    month: string,
    now: Date,
  ): Promise<ReviewFacts> {
    const today = todayIn(branch.timezone, now);
    const span = monthSpan(month);
    const through = span.to < today ? span.to : today;
    const [days, warnings, work] = await Promise.all([
      this.attendance.rowsFor(
        employee.employeeProfileId,
        span.from,
        through,
        [branch.id],
        now,
      ),
      this.prisma.employeeWarning.count({
        where: {
          branchId: branch.id,
          employeeProfileId: employee.employeeProfileId,
          status: "ISSUED",
          happenedOn: { gte: toDbDate(span.from), lte: toDbDate(through) },
        },
      }),
      employee.userId
        ? this.byAccount(branch, employee.userId, month, through, today)
        : { tasks: null, target: null, sessions: null },
    ]);
    const s = summarizeAttendance(days);
    return {
      through,
      attendance:
        s.days === 0
          ? null
          : {
              days: s.days,
              present: s.present,
              absent: s.absent,
              onLeave: s.onLeave,
              lateDays: s.lateDays,
              lateMinutes: s.lateMinutes,
              workedMinutes: s.workedMinutes,
            },
      ...work,
      warnings,
    };
  }

  /** What is kept under the person's account: tasks, sales and trainer sessions. */
  private async byAccount(
    branch: { id: string; timezone: string },
    userId: string,
    month: string,
    through: string,
    today: string,
  ): Promise<Pick<ReviewFacts, "tasks" | "target" | "sessions">> {
    const span = monthSpan(month);
    const start = localMidnightUtc(span.from, branch.timezone);
    const end = localMidnightUtc(addDays(through, 1), branch.timezone);
    const [done, overdue, target, account] = await Promise.all([
      this.prisma.staffTask.findMany({
        where: {
          branchId: branch.id,
          assignedToId: userId,
          status: "DONE",
          closedAt: { gte: start, lt: end },
        },
        select: { dueOn: true, closedAt: true },
      }),
      this.prisma.staffTask.count({
        where: {
          branchId: branch.id,
          assignedToId: userId,
          status: { in: OPEN_STATUSES },
          dueOn: {
            gte: toDbDate(span.from),
            lte: toDbDate(through),
            lt: toDbDate(today),
          },
        },
      }),
      this.prisma.salesTarget.findFirst({
        where: {
          branchId: branch.id,
          sellerId: userId,
          month: toDbDate(span.from),
        },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          staffClassifications: true,
          // A trainer of another branch only is no trainer here.
          staffAssignments: {
            where: {
              role: "TRAINER",
              OR: [{ branchId: branch.id }, { branchId: null }],
            },
            select: { id: true },
            take: 1,
          },
        },
      }),
    ]);
    const isTrainer =
      account?.staffClassifications.includes("TRAINER") ||
      (account?.staffAssignments.length ?? 0) > 0;
    const [sales, sessions] = await Promise.all([
      target
        ? branchSales(this.prisma, branch.id, span.from, span.to, userId)
        : [],
      isTrainer
        ? trainerSessionsDone(this.prisma, userId, branch.id, start, end)
        : null,
    ]);
    const progress =
      target &&
      progressOf(
        target.amount,
        soldOf(
          sales,
          month,
          target.currency,
          target.counts as TargetCounts,
          userId,
        ).counted,
        month,
        today,
      );
    const withDay = done.filter((task) => task.dueOn !== null);
    return {
      tasks:
        done.length + overdue === 0
          ? null
          : {
              done: done.length,
              withDay: withDay.length,
              // By the branch's own calendar: finished before midnight of its day.
              onTime: withDay.filter(
                (task) =>
                  task.dueOn !== null &&
                  task.closedAt !== null &&
                  todayIn(branch.timezone, task.closedAt) <=
                    fromDbDate(task.dueOn),
              ).length,
              overdue,
            },
      target: progress
        ? {
            percent: progress.percent,
            reached: progress.status === "REACHED",
          }
        : null,
      sessions,
    };
  }
}
