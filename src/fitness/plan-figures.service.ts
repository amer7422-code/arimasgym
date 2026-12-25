import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { StaffContext } from "../auth/staff-scope";
import { addDays, localMidnightUtc, todayIn } from "../common/dates";
import { PrismaService } from "../prisma/prisma.service";
import { dailyCaloriesOfPlans, personNames } from "./fitness.common";
import type { FitnessPlanFiguresDto } from "./fitness.dto";
import type { FitnessPlanFiguresResponse } from "./fitness.response";
import { calorieBands, countByMonth, lastMonths } from "./fitness.rules";
import { FitnessPlansService } from "./plans.service";

// FIT-PLANS-02: the figures over the members' plans of one kind at a branch. They count the same members the lists show:
// the branch's for a reader, the caller's own for a trainer. Everything is worked out from the plans themselves; what a
// member ate or trained is not kept, so nothing here says it.

const WEEK = 7;
const MONTHS = 6;
const TOP = 8;

@Injectable()
export class PlanFiguresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: FitnessPlansService,
  ) {}

  async figures(
    actor: StaffContext,
    q: FitnessPlanFiguresDto,
    now = new Date(),
  ): Promise<FitnessPlanFiguresResponse> {
    const { today, timezone, member } = await this.plans.branchMembers(
      actor,
      q.branchId,
      now,
    );
    const days = q.days ?? 30;
    const since = (count: number) =>
      localMidnightUtc(addDays(today, 1 - count), timezone);
    const months = lastMonths(today, MONTHS);
    const ofKind: Prisma.MemberFitnessPlanWhereInput = { kind: q.kind, member };
    const subscribed: Prisma.MemberWhereInput = {
      AND: [member, this.plans.subscribedMembers(today)],
    };

    const [running, writtenThisWeek, subscribedCount, without, written] =
      await Promise.all([
        this.prisma.memberFitnessPlan.findMany({
          where: { ...ofKind, status: "ACTIVE" },
          select: { id: true },
        }),
        this.prisma.memberFitnessPlan.count({
          where: { ...ofKind, createdAt: { gte: since(WEEK) } },
        }),
        this.prisma.member.count({ where: subscribed }),
        this.prisma.member.count({
          where: { AND: [subscribed, this.plans.noPlan(q.kind, today)] },
        }),
        this.prisma.memberFitnessPlan.findMany({
          where: {
            ...ofKind,
            createdAt: {
              gte: new Date(
                Math.min(
                  since(days).getTime(),
                  localMidnightUtc(`${months[0]}-01`, timezone).getTime(),
                ),
              ),
            },
          },
          select: { createdAt: true, createdById: true, subscriptionId: true },
        }),
      ]);

    const ids = running.map((p) => p.id);
    const [calories, withVideo, most] = await Promise.all([
      q.kind === "MEAL"
        ? dailyCaloriesOfPlans(this.prisma, ids)
        : new Map<string, number>(),
      q.kind === "WORKOUT"
        ? this.prisma.memberFitnessPlan.count({
            where: {
              id: { in: ids },
              items: { some: { exercise: { videoUrl: { not: null } } } },
            },
          })
        : 0,
      this.prisma.$queryRaw<{ name: string; count: number }[]>`
        SELECT i.name, count(DISTINCT i.plan_id)::int AS count
        FROM member_fitness_plan_items i
        WHERE i.plan_id = ANY(${ids}::uuid[])
        GROUP BY i.name
        ORDER BY 2 DESC, 1
        LIMIT ${TOP}`,
    ]);

    const start = since(days);
    const inPeriod = written.filter((p) => p.createdAt >= start);
    const byWriter = new Map<string, number>();
    // A plan that a sale gave was written by nobody.
    for (const plan of inPeriod)
      if (plan.subscriptionId === null)
        byWriter.set(
          plan.createdById,
          (byWriter.get(plan.createdById) ?? 0) + 1,
        );
    const writers = [...byWriter]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, TOP);
    const person = await personNames(
      this.prisma,
      writers.map(([id]) => id),
    );
    const perPlan = [...calories.values()];
    return {
      kind: q.kind,
      days,
      running: running.length,
      writtenThisWeek,
      subscribedMembers: subscribedCount,
      membersWithPlan: subscribedCount - without,
      averageDailyCalories: perPlan.length
        ? Math.round(perPlan.reduce((sum, n) => sum + n, 0) / perPlan.length)
        : null,
      withVideo,
      written: inPeriod.length,
      fromPackage: inPeriod.filter((p) => p.subscriptionId !== null).length,
      writers: writers.map(([id, count]) => ({ ...person(id), count })),
      most,
      calorieBands: q.kind === "MEAL" ? calorieBands(perPlan) : [],
      months: countByMonth(
        months,
        written.map((p) => todayIn(timezone, p.createdAt)),
      ),
    };
  }
}
