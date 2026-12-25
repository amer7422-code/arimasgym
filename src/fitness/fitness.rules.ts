import { addDays } from "../common/dates";

// FIT-PLANS-01: the rules of workout and meal plans, apart from the database so they can be tested alone.

export const FITNESS_KINDS = ["WORKOUT", "MEAL"] as const;
export type FitnessKind = (typeof FITNESS_KINDS)[number];

export const MUSCLE_GROUPS = [
  "CHEST",
  "BACK",
  "SHOULDERS",
  "ARMS",
  "LEGS",
  "GLUTES",
  "CORE",
  "FULL_BODY",
  "CARDIO",
  "STRETCH",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const MEAL_SLOTS = [
  "BREAKFAST",
  "LUNCH",
  "DINNER",
  "SNACK",
  "ANY",
] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export const MAX_DAYS = 7;
export const MAX_ITEMS = 150;
// A plan that ends within these days is shown as ending, so the next one can be prepared.
export const ENDING_SOON_DAYS = 7;

export interface FitnessLine {
  dayNo: number;
  exerciseId?: string | null;
  mealId?: string | null;
  slot?: string | null;
  sets?: number | null;
  reps?: string | null;
  weight?: string | null;
  minutes?: number | null;
  restSeconds?: number | null;
  amount?: string | null;
}

// Why the lines do not fit a plan of this kind; null when they do.
export function linesProblem(
  kind: FitnessKind,
  days: number,
  lines: readonly FitnessLine[],
): string | null {
  if (lines.length === 0) return "Add at least one line";
  if (lines.length > MAX_ITEMS)
    return `A plan holds at most ${MAX_ITEMS} lines`;
  for (const line of lines) {
    if (line.dayNo < 1 || line.dayNo > days)
      return "A line is on a day the plan does not have";
    if (kind === "WORKOUT") {
      if (!line.exerciseId || line.mealId)
        return "A workout plan holds exercises only";
      if (line.slot || line.amount)
        return "A meal time or amount belongs to a meal plan";
    } else {
      if (!line.mealId || line.exerciseId)
        return "A meal plan holds meals only";
      if (
        line.sets ||
        line.reps ||
        line.weight ||
        line.minutes ||
        line.restSeconds
      )
        return "Sets, weight and rest belong to a workout plan";
    }
  }
  return null;
}

export type FitnessPlanState =
  "UPCOMING" | "CURRENT" | "ENDING" | "DONE" | "ENDED";

// DONE: its last day has passed and nobody has ended it or given the next one.
export function planState(
  plan: { status: string; startsOn: string; endsOn: string | null },
  today: string,
): FitnessPlanState {
  if (plan.status === "ENDED") return "ENDED";
  if (plan.endsOn !== null && plan.endsOn < today) return "DONE";
  if (plan.startsOn > today) return "UPCOMING";
  if (plan.endsOn !== null && plan.endsOn <= addDays(today, ENDING_SOON_DAYS))
    return "ENDING";
  return "CURRENT";
}

// The last day of a plan of so many weeks, both ends counted. No weeks: it runs until somebody ends it.
export function endOfWeeks(
  startsOn: string,
  weeks: number | null,
): string | null {
  return weeks === null ? null : addDays(startsOn, weeks * 7 - 1);
}

export interface MealFigures {
  dayNo: number;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export interface DayTotal {
  dayNo: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  // Some meal of the day has no calories in the library, so the real total is higher.
  incomplete: boolean;
}

// What the meals of each day add up to, one portion each.
export function dayTotals(meals: readonly MealFigures[]): DayTotal[] {
  const days = new Map<number, DayTotal>();
  for (const meal of meals) {
    const day = days.get(meal.dayNo) ?? {
      dayNo: meal.dayNo,
      calories: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
      incomplete: false,
    };
    day.calories += meal.calories ?? 0;
    day.proteinG += meal.proteinG ?? 0;
    day.carbsG += meal.carbsG ?? 0;
    day.fatG += meal.fatG ?? 0;
    day.incomplete ||= meal.calories === null;
    days.set(meal.dayNo, day);
  }
  return [...days.values()].sort((a, b) => a.dayNo - b.dayNo);
}

// FIT-PLANS-02: what one day of the plan comes to, over the days whose meals have figures. Null when none has.
export function dailyAverage(totals: readonly DayTotal[]): number | null {
  const known = totals.filter((t) => t.calories > 0);
  if (known.length === 0) return null;
  return Math.round(
    known.reduce((sum, t) => sum + t.calories, 0) / known.length,
  );
}

export interface CalorieBand {
  from: number;
  // Null: no upper end.
  to: number | null;
  count: number;
}

const BAND_STARTS = [0, 1200, 1500, 1800, 2200] as const;

// How many plans fall in each band of calories a day; every band is there, so the chart keeps its shape.
export function calorieBands(values: readonly number[]): CalorieBand[] {
  return BAND_STARTS.map((from, at) => {
    const next = BAND_STARTS[at + 1];
    return {
      from,
      to: next === undefined ? null : next - 1,
      count: values.filter((v) => v >= from && (next === undefined || v < next))
        .length,
    };
  });
}

// The months that end with today's, oldest first: ["2026-11", "2026-12"].
export function lastMonths(today: string, count: number): string[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return Array.from({ length: count }, (_, at) => {
    const index = year * 12 + (month - 1) - (count - 1 - at);
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  });
}

export function countByMonth(
  months: readonly string[],
  dates: readonly string[],
): { month: string; count: number }[] {
  return months.map((month) => ({
    month,
    count: dates.filter((d) => d.startsWith(month)).length,
  }));
}

// A sale gives the package's template only when the member has nothing running of that kind: a plan the trainer wrote is
// never replaced by a renewal.
export function saleMayAssign(
  running: { status: string; startsOn: string; endsOn: string | null } | null,
  today: string,
): boolean {
  if (running === null) return true;
  const state = planState(running, today);
  return state === "DONE" || state === "ENDED";
}
