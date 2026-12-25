import { BadRequestException, ForbiddenException } from "@nestjs/common";
import type { Exercise, Meal, Prisma } from "@prisma/client";
import type { StaffContext } from "../auth/staff-scope";
import type { Permission } from "../common/permissions";
import type { FitnessLineDto } from "./fitness.dto";
import type {
  ExerciseResponse,
  FitnessLineResponse,
  MealResponse,
  PersonName,
} from "./fitness.response";
import {
  dayTotals,
  linesProblem,
  type DayTotal,
  type FitnessKind,
} from "./fitness.rules";

// FIT-PLANS-01: what the library, the templates and the member plans share.
export type Tx = Prisma.TransactionClient;

const READERS: readonly Permission[] = [
  "fitness.library.manage",
  "fitness.plan.read",
  "fitness.plan.manage",
  "fitness.plan.own",
];

// The library and the templates hold no member data and are one for the club, so anybody who works with plans at any
// branch reads them.
export function assertReadsFitness(actor: StaffContext): void {
  if (!READERS.some((p) => actor.permissions.has(p)))
    throw new ForbiddenException(
      "Reading workout and meal plans is not in your role",
    );
}

export function exerciseView(row: Exercise): ExerciseResponse {
  return {
    id: row.id,
    name: row.name,
    muscleGroup: row.muscleGroup,
    equipment: row.equipment,
    instructions: row.instructions,
    videoUrl: row.videoUrl,
    isActive: row.isActive,
  };
}

export function mealView(row: Meal): MealResponse {
  return {
    id: row.id,
    name: row.name,
    slot: row.slot,
    ingredients: row.ingredients,
    preparation: row.preparation,
    allergens: row.allergens,
    calories: row.calories,
    proteinG: row.proteinG,
    carbsG: row.carbsG,
    fatG: row.fatG,
    isActive: row.isActive,
  };
}

export const LINES = {
  include: { exercise: true, meal: true },
  orderBy: { position: "asc" },
} as const;

interface LineRow {
  dayNo: number;
  exerciseId: string | null;
  mealId: string | null;
  slot: string | null;
  sets: number | null;
  reps: string | null;
  weight: string | null;
  minutes: number | null;
  restSeconds: number | null;
  amount: string | null;
  note: string | null;
  exercise: Exercise | null;
  meal: Meal | null;
}

// A plan keeps the name it was written with; a template shows the library's name of today.
export function lineView(
  row: LineRow & { name?: string },
): FitnessLineResponse {
  return {
    dayNo: row.dayNo,
    exerciseId: row.exerciseId,
    mealId: row.mealId,
    name: row.name ?? row.exercise?.name ?? row.meal?.name ?? "",
    slot: row.slot,
    sets: row.sets,
    reps: row.reps,
    weight: row.weight,
    minutes: row.minutes,
    restSeconds: row.restSeconds,
    amount: row.amount,
    note: row.note,
    exercise: row.exercise ? exerciseView(row.exercise) : null,
    meal: row.meal ? mealView(row.meal) : null,
  };
}

export function totalsOf(rows: readonly LineRow[]): DayTotal[] {
  return dayTotals(
    rows.flatMap((r) =>
      r.meal
        ? [
            {
              dayNo: r.dayNo,
              calories: r.meal.calories,
              proteinG: r.meal.proteinG,
              carbsG: r.meal.carbsG,
              fatG: r.meal.fatG,
            },
          ]
        : [],
    ),
  );
}

// FIT-PLANS-02: calories a day of many plans or templates at once, over the days whose meals have figures, as
// dailyAverage works it out for one. What has no figures is left out of the map.
export async function dailyCaloriesOfPlans(
  db: Pick<Tx, "$queryRaw">,
  ids: readonly string[],
): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await db.$queryRaw<{ id: string; calories: number }[]>`
    SELECT d.id, round(avg(d.total))::int AS calories
    FROM (SELECT i.plan_id AS id, i.day_no, sum(m.calories) AS total
          FROM member_fitness_plan_items i JOIN meals m ON m.id = i.meal_id
          WHERE i.plan_id = ANY(${[...ids]}::uuid[])
          GROUP BY i.plan_id, i.day_no HAVING sum(m.calories) > 0) d
    GROUP BY d.id`;
  return new Map(rows.map((r) => [r.id, r.calories]));
}

export async function dailyCaloriesOfTemplates(
  db: Pick<Tx, "$queryRaw">,
  ids: readonly string[],
): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await db.$queryRaw<{ id: string; calories: number }[]>`
    SELECT d.id, round(avg(d.total))::int AS calories
    FROM (SELECT i.template_id AS id, i.day_no, sum(m.calories) AS total
          FROM fitness_template_items i JOIN meals m ON m.id = i.meal_id
          WHERE i.template_id = ANY(${[...ids]}::uuid[])
          GROUP BY i.template_id, i.day_no HAVING sum(m.calories) > 0) d
    GROUP BY d.id`;
  return new Map(rows.map((r) => [r.id, r.calories]));
}

export interface CheckedLine {
  dayNo: number;
  position: number;
  exerciseId: string | null;
  mealId: string | null;
  slot: string | null;
  sets: number | null;
  reps: string | null;
  weight: string | null;
  minutes: number | null;
  restSeconds: number | null;
  amount: string | null;
  note: string | null;
}

// Checks the lines against the kind and the library and returns the rows to write with the library's names. What was
// switched off may stay where it already was (`kept`), but cannot be added anew.
export async function checkLines(
  tx: Tx,
  kind: FitnessKind,
  days: number,
  lines: readonly FitnessLineDto[],
  kept: ReadonlySet<string> = new Set(),
): Promise<{ rows: CheckedLine[]; name: (row: CheckedLine) => string }> {
  const problem = linesProblem(kind, days, lines);
  if (problem) throw new BadRequestException(problem);
  const ids = [
    ...new Set(
      lines.map(
        (l) => (kind === "WORKOUT" ? l.exerciseId : l.mealId) as string,
      ),
    ),
  ];
  const query = {
    where: { id: { in: ids } },
    select: { id: true, name: true, isActive: true },
  };
  const found =
    kind === "WORKOUT"
      ? await tx.exercise.findMany(query)
      : await tx.meal.findMany(query);
  const names = new Map(found.map((f) => [f.id, f.name]));
  if (names.size !== ids.length)
    throw new BadRequestException(
      kind === "WORKOUT" ? "Unknown exercise" : "Unknown meal",
    );
  const off = found.find((f) => !f.isActive && !kept.has(f.id));
  if (off) throw new BadRequestException(`${off.name} is turned off`);
  const rows = lines.map((l, position) => ({
    dayNo: l.dayNo,
    position,
    exerciseId: l.exerciseId ?? null,
    mealId: l.mealId ?? null,
    slot: l.slot ?? null,
    sets: l.sets ?? null,
    reps: l.reps ?? null,
    weight: l.weight ?? null,
    minutes: l.minutes ?? null,
    restSeconds: l.restSeconds ?? null,
    amount: l.amount ?? null,
    note: l.note ?? null,
  }));
  return {
    rows,
    name: (row) =>
      names.get((row.exerciseId ?? row.mealId) as string) as string,
  };
}

export function usedIds(
  rows: readonly { exerciseId: string | null; mealId: string | null }[],
): Set<string> {
  return new Set(rows.map((r) => (r.exerciseId ?? r.mealId) as string));
}

export async function personNames(
  db: Pick<Tx, "user">,
  ids: readonly (string | null)[],
): Promise<(id: string) => PersonName> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const people =
    wanted.length === 0
      ? []
      : await db.user.findMany({
          where: { id: { in: wanted } },
          select: { id: true, fullName: true, phone: true },
        });
  const names = new Map(people.map((p) => [p.id, p.fullName ?? p.phone]));
  return (id) => ({ id, name: names.get(id) ?? null });
}
