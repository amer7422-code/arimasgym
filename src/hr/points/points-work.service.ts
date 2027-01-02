import { Injectable } from "@nestjs/common";
import type { StaffContext } from "../../auth/staff-scope";
import {
  addDays,
  fromDbDate,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../../common/dates";
import { PrismaService } from "../../prisma/prisma.service";
import { branchSales } from "../../reports/seller-sales";
import { BONUS_SLIP, isFinalSlip } from "../../targets/target-bonus";
import {
  monthSpan,
  progressOf,
  soldOf,
  type TargetCounts,
} from "../../targets/targets.rules";
import { doneByMonth, goalOf } from "../../trainer-targets/trainer-month";
import { trainerProgress } from "../../trainer-targets/trainer-targets.rules";
import { averageOf } from "../reviews/reviews.rules";
import type { PlanEmployee } from "../shifts.service";
import { StaffAttendanceService } from "../staff-attendance.service";
import { summarizeAttendance } from "../staff-screens.service";
import { NO_WORK, taskResult, type Work } from "./points.rules";

// POINTS-01: what each person did in a month at a branch. Every figure is counted by the feature that owns it, with the same
// query as that feature's own page, so the points never say another number than the page does.

type Branch = { id: string; timezone: string };
type Person = Pick<PlanEmployee, "employeeProfileId" | "userId">;

@Injectable()
export class PointsWorkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attendance: StaffAttendanceService,
  ) {}

  /** By employee file. Whoever did nothing has NO_WORK. */
  async of(
    actor: StaffContext,
    branch: Branch,
    people: readonly Person[],
    month: string,
    now: Date,
  ): Promise<Map<string, Work>> {
    const work = new Map<string, Work>(
      people.map((one) => [one.employeeProfileId, { ...NO_WORK }]),
    );
    if (people.length === 0) return work;
    const accounts = new Map(
      people.flatMap((one) =>
        one.userId ? [[one.userId, one.employeeProfileId] as const] : [],
      ),
    );
    const byAccount = (userId: string | null): Work | undefined => {
      const file = userId ? accounts.get(userId) : undefined;
      return file ? work.get(file) : undefined;
    };
    const userIds = [...accounts.keys()];
    const today = todayIn(branch.timezone, now);
    await Promise.all([
      this.addAttendance(actor, branch, people, month, today, now, work),
      this.addTasks(branch, userIds, month, today, byAccount),
      this.addSalesTargets(branch, userIds, month, today, byAccount),
      this.addTrainerTargets(branch, userIds, month, today, byAccount),
      this.addReviews(branch, people, month, work),
    ]);
    return work;
  }

  private async addAttendance(
    actor: StaffContext,
    branch: Branch,
    people: readonly Person[],
    month: string,
    today: string,
    now: Date,
    work: Map<string, Work>,
  ): Promise<void> {
    const { from, to } = monthSpan(month);
    const only = people.length === 1 ? people[0] : undefined;
    const { rows } = await this.attendance.daily(
      actor,
      {
        branchId: branch.id,
        from,
        to: to < today ? to : today,
        ...(only ? { employeeProfileId: only.employeeProfileId } : {}),
      },
      now,
    );
    for (const [id, one] of work) {
      // Nobody can be on time without an hour to come at, so only planned days count.
      const days = rows.filter(
        (row) => row.employee.employeeProfileId === id && row.shift !== null,
      );
      const sum = summarizeAttendance(days);
      one.attended = sum.present;
      one.absent = sum.absent;
      one.onTimeDays = days.filter(
        (row) =>
          row.firstIn !== null &&
          row.lateMinutes === 0 &&
          summarizeAttendance([row]).present === 1,
      ).length;
    }
  }

  private async addTasks(
    branch: Branch,
    userIds: string[],
    month: string,
    today: string,
    of: (userId: string | null) => Work | undefined,
  ): Promise<void> {
    const { from, to } = monthSpan(month);
    const tasks = await this.prisma.staffTask.findMany({
      where: {
        branchId: branch.id,
        assignedToId: { in: userIds },
        status: { not: "CANCELLED" },
        OR: [
          { dueOn: { gte: toDbDate(from), lte: toDbDate(to) } },
          {
            dueOn: null,
            closedAt: {
              gte: localMidnightUtc(from, branch.timezone),
              lt: localMidnightUtc(addDays(to, 1), branch.timezone),
            },
          },
        ],
      },
      select: {
        assignedToId: true,
        createdById: true,
        status: true,
        dueOn: true,
        closedAt: true,
      },
    });
    for (const task of tasks) {
      const one = of(task.assignedToId);
      if (!one) continue;
      const result = taskResult(
        {
          assignedToId: task.assignedToId,
          createdById: task.createdById,
          status: task.status,
          dueOn: task.dueOn ? fromDbDate(task.dueOn) : null,
          closedOn: task.closedAt
            ? todayIn(branch.timezone, task.closedAt)
            : null,
        },
        month,
        today,
      );
      if (result === "DONE") one.tasks += 1;
      if (result === "MISSED") one.missedTasks += 1;
    }
  }

  private async addSalesTargets(
    branch: Branch,
    userIds: string[],
    month: string,
    today: string,
    of: (userId: string | null) => Work | undefined,
  ): Promise<void> {
    const targets = await this.prisma.salesTarget.findMany({
      where: {
        branchId: branch.id,
        month: toDbDate(`${month}-01`),
        sellerId: { in: userIds },
      },
    });
    if (targets.length === 0) return;
    const { from, to } = monthSpan(month);
    const sales = await branchSales(
      this.prisma,
      branch.id,
      from,
      to,
      targets.length === 1 ? (targets[0]?.sellerId ?? undefined) : undefined,
    );
    for (const target of targets) {
      const one = of(target.sellerId);
      if (!one || !target.sellerId) continue;
      const { counted } = soldOf(
        sales,
        month,
        target.currency,
        target.counts as TargetCounts,
        target.sellerId,
      );
      if (progressOf(target.amount, counted, month, today).status === "REACHED")
        one.targets += 1;
    }
  }

  private async addTrainerTargets(
    branch: Branch,
    userIds: string[],
    month: string,
    today: string,
    of: (userId: string | null) => Work | undefined,
  ): Promise<void> {
    const targets = await this.prisma.trainerTarget.findMany({
      where: {
        branchId: branch.id,
        month: toDbDate(`${month}-01`),
        trainerId: { in: userIds },
      },
      include: { paid: { select: { slip: BONUS_SLIP } } },
    });
    if (targets.length === 0) return;
    const doneBy = await doneByMonth(
      this.prisma,
      branch,
      targets.map((target) => target.trainerId),
      month,
      month,
      today,
    );
    for (const target of targets) {
      const one = of(target.trainerId);
      if (!one) continue;
      // A bonus in an approved month keeps the figures it was paid on, as the trainers' targets page does.
      const reached =
        (target.paid && isFinalSlip(target.paid.slip)) ||
        trainerProgress(
          goalOf(target),
          doneBy(target.trainerId, month),
          month,
          today,
        ).status === "REACHED";
      if (reached) one.targets += 1;
    }
  }

  /** Only what was shared: nobody learns here of a draft. */
  private async addReviews(
    branch: Branch,
    people: readonly Person[],
    month: string,
    work: Map<string, Work>,
  ): Promise<void> {
    const reviews = await this.prisma.staffReview.findMany({
      where: {
        branchId: branch.id,
        month: toDbDate(`${month}-01`),
        status: "SHARED",
        employeeProfileId: { in: people.map((one) => one.employeeProfileId) },
      },
      select: { employeeProfileId: true, scores: { select: { score: true } } },
    });
    for (const review of reviews) {
      const one = work.get(review.employeeProfileId);
      if (one) one.review = averageOf(review.scores.map((row) => row.score));
    }
  }
}
