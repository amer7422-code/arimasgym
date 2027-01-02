import { TOP_SCORE } from "../reviews/reviews.rules";

// POINTS-01: the sums behind the points and the badges of the staff. Nothing here reads the database, and no total is ever
// stored: what somebody did is counted from the feature that owns it, and only what a manager gave is kept. Points are never
// money and change no payslip.

/** How much each thing is worth. Zero switches it off. */
export interface PointValues {
  /** A working day attended without being late. */
  onTimeDay: number;
  /** A task from somebody else, finished by its day. */
  task: number;
  /** A sales target or a trainer's target that is reached. */
  target: number;
  /** A shared review with the full mark; a lower average gives its share of it. */
  review: number;
}
export type PointSource = keyof PointValues;
export const POINT_SOURCES: readonly PointSource[] = [
  "onTimeDay",
  "task",
  "target",
  "review",
];
export const MOST_PER_SOURCE: Record<PointSource, number> = {
  onTimeDay: 50,
  task: 50,
  target: 500,
  review: 500,
};
/** What the form starts from. Nothing counts until the owner starts the points. */
export const FIRST_VALUES: PointValues = {
  onTimeDay: 2,
  task: 3,
  target: 30,
  review: 25,
};
/** The most points that one award can carry. */
export const MOST_GIVEN = 50;
/** How far back a month can be opened. */
export const POINT_MONTHS_BACK = 24;

/** The badges that a month earns by itself once it is over. */
export const EARNED_BADGES = ["PUNCTUAL", "TASKS", "TARGET", "REVIEW"] as const;
/** The badges that a manager gives, with the reason. */
export const GIVEN_BADGES = [
  "TEAMWORK",
  "CARE",
  "INITIATIVE",
  "THANKS",
] as const;
export type EarnedBadge = (typeof EARNED_BADGES)[number];
export type GivenBadge = (typeof GIVEN_BADGES)[number];
export type Badge = EarnedBadge | GivenBadge;

export const DAYS_FOR_PUNCTUAL = 10;
export const TASKS_FOR_BADGE = 5;
export const AVERAGE_FOR_BADGE = 4.5;

/** What somebody did in a month at a branch, as the features that own it count it. */
export interface Work {
  /** Days attended, and how many of them without being late. */
  attended: number;
  onTimeDays: number;
  absent: number;
  /** Tasks from others finished by their day, and the ones that were not. */
  tasks: number;
  missedTasks: number;
  targets: number;
  /** The average of the shared review, or null without one. */
  review: number | null;
}
export const NO_WORK: Work = {
  attended: 0,
  onTimeDays: 0,
  absent: 0,
  tasks: 0,
  missedTasks: 0,
  targets: 0,
  review: null,
};

export type PointParts = Record<PointSource, number>;

export function partsOf(work: Work, values: PointValues): PointParts {
  return {
    onTimeDay: work.onTimeDays * values.onTimeDay,
    task: work.tasks * values.task,
    target: work.targets * values.target,
    review:
      work.review === null
        ? 0
        : Math.round((work.review * values.review) / TOP_SCORE),
  };
}

export const sumOf = (parts: PointParts, given: number): number =>
  POINT_SOURCES.reduce((total, source) => total + parts[source], given);

/** Decided once the month is over, so that a badge is not taken back a week later. */
export function earnedBadges(
  work: Work,
  month: string,
  today: string,
): EarnedBadge[] {
  if (month >= today.slice(0, 7)) return [];
  const badges: EarnedBadge[] = [];
  if (
    work.attended >= DAYS_FOR_PUNCTUAL &&
    work.onTimeDays === work.attended &&
    work.absent === 0
  )
    badges.push("PUNCTUAL");
  if (work.tasks >= TASKS_FOR_BADGE && work.missedTasks === 0)
    badges.push("TASKS");
  if (work.targets > 0) badges.push("TARGET");
  if (work.review !== null && work.review >= AVERAGE_FOR_BADGE)
    badges.push("REVIEW");
  return badges;
}

export interface TaskLike {
  assignedToId: string | null;
  createdById: string;
  status: string;
  /** Calendar days of the branch. */
  dueOn: string | null;
  closedOn: string | null;
}

/**
 * Whether a task counts for its assignee in the month. A task belongs to the month of its day; one without a day to the
 * month it was finished in. One that somebody wrote for themself never counts.
 */
export function taskResult(
  task: TaskLike,
  month: string,
  today: string,
): "DONE" | "MISSED" | null {
  if (!task.assignedToId || task.assignedToId === task.createdById) return null;
  if (task.status === "CANCELLED") return null;
  const done = task.status === "DONE" && task.closedOn !== null;
  const day = task.dueOn ?? (done ? task.closedOn : null);
  if (!day?.startsWith(month)) return null;
  if (done && (task.dueOn === null || (task.closedOn ?? "") <= task.dueOn))
    return "DONE";
  return task.dueOn !== null && task.dueOn < today ? "MISSED" : null;
}

/** The most points first. Equal points share a place, and the next one stands after all of them. */
export function placesOf<T>(
  rows: readonly T[],
  of: (row: T) => { total: number; name: string },
): { rank: number; row: T }[] {
  const sorted = [...rows].sort(
    (a, b) =>
      of(b).total - of(a).total || of(a).name.localeCompare(of(b).name, "ar"),
  );
  const places: { rank: number; row: T }[] = [];
  for (const [index, row] of sorted.entries()) {
    const before = places[index - 1];
    places.push({
      rank:
        before && of(before.row).total === of(row).total
          ? before.rank
          : index + 1,
      row,
    });
  }
  return places;
}
