import type { Prisma } from "@prisma/client";
import { fromDbDate, toDbDate } from "../common/dates";
import { endOfWeeks, saleMayAssign, type FitnessKind } from "./fitness.rules";

// FIT-PLANS-01: when a package is sold, its workout and meal templates become the member's own plans, starting with the
// subscription. Only when the owner turned it on in the package policy, only templates that are still on, and never over
// a plan that is running. Called by SubscriptionsService.sell inside the sale's transaction, which already holds the
// member's lock; this module owns the tables it writes. Returns how many plans were given.
export async function assignPackageTemplates(
  tx: Prisma.TransactionClient,
  sale: {
    packageId: string;
    subscriptionId: string;
    memberId: string;
    branchId: string;
    startsOn: string;
    today: string;
    staffId: string;
  },
  now = new Date(),
): Promise<number> {
  const settings = await tx.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: { assignPlanTemplates: true },
  });
  if (!settings?.assignPlanTemplates) return 0;
  const chosen = await tx.packageFitnessTemplate.findMany({
    where: { planId: sale.packageId, template: { isActive: true } },
    include: {
      template: {
        include: {
          items: {
            include: {
              exercise: { select: { name: true } },
              meal: { select: { name: true } },
            },
            orderBy: { position: "asc" },
          },
        },
      },
    },
  });
  let given = 0;
  for (const { kind, template } of chosen) {
    const running = await tx.memberFitnessPlan.findFirst({
      where: { memberId: sale.memberId, kind, status: "ACTIVE" },
      select: { id: true, status: true, startsOn: true, endsOn: true },
    });
    const dates = running && {
      status: running.status,
      startsOn: fromDbDate(running.startsOn),
      endsOn: running.endsOn ? fromDbDate(running.endsOn) : null,
    };
    if (!saleMayAssign(dates, sale.today)) continue;
    // Its last day has passed: it makes room for the new one.
    if (running)
      await tx.memberFitnessPlan.update({
        where: { id: running.id },
        data: { status: "ENDED", endedById: sale.staffId, endedAt: now },
      });
    const endsOn = endOfWeeks(sale.startsOn, template.weeks);
    const plan = await tx.memberFitnessPlan.create({
      data: {
        memberId: sale.memberId,
        branchId: sale.branchId,
        kind: kind as FitnessKind,
        name: template.name,
        goal: template.goal,
        note: template.note,
        days: template.days,
        startsOn: toDbDate(sale.startsOn),
        endsOn: endsOn ? toDbDate(endsOn) : null,
        templateId: template.id,
        subscriptionId: sale.subscriptionId,
        createdById: sale.staffId,
      },
      select: { id: true },
    });
    await tx.memberFitnessPlanItem.createMany({
      data: template.items.map((i) => ({
        planId: plan.id,
        dayNo: i.dayNo,
        position: i.position,
        exerciseId: i.exerciseId,
        mealId: i.mealId,
        name: i.exercise?.name ?? i.meal?.name ?? template.name,
        slot: i.slot,
        sets: i.sets,
        reps: i.reps,
        weight: i.weight,
        minutes: i.minutes,
        restSeconds: i.restSeconds,
        amount: i.amount,
        note: i.note,
      })),
    });
    given += 1;
  }
  return given;
}
