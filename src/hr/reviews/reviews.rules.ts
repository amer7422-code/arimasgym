import { shiftMonth } from "../../targets/targets.rules";

// REVIEWS-01: the rules behind a monthly review of a staff member. Nothing here reads the database.

/** Every item is given a whole number from 1 to this. */
export const TOP_SCORE = 5;
/** A review can be written for this month and for this many before it. */
export const MONTHS_BACK = 12;
/** An empty list would give a review without a score. */
export const MAX_CRITERIA = 15;

export type ReviewStatus = "DRAFT" | "SHARED";
// NONE: nobody wrote it. READ: shared, and the employee confirmed that they read it.
export type ReviewState = "NONE" | ReviewStatus | "READ";

export function stateOf(
  review: { status: string; acknowledgedAt: Date | null } | null | undefined,
): ReviewState {
  if (!review) return "NONE";
  if (review.status !== "SHARED") return "DRAFT";
  return review.acknowledgedAt ? "READ" : "SHARED";
}

/** The average with one decimal, or null when nothing is scored. Every item weighs the same. */
export function averageOf(scores: readonly number[]): number | null {
  if (scores.length === 0) return null;
  const sum = scores.reduce((total, score) => total + score, 0);
  return Math.round((sum / scores.length) * 10) / 10;
}

export function monthInReach(month: string, today: string): boolean {
  const now = today.slice(0, 7);
  return month <= now && month >= shiftMonth(now, -MONTHS_BACK);
}

/** What somebody holds at the branch, and whether the review is about themself. */
export interface ReviewReader {
  own: boolean;
  /** hr.reviews.own, at any branch: a review stays its employee's after they move. */
  ownRight: boolean;
  read: boolean;
  write: boolean;
}

export interface ReviewRights {
  /** Read the review itself, not only that there is one. */
  see: boolean;
  /** Read the note that is kept from the employee. */
  seePrivate: boolean;
  write: boolean;
  /** Take a shared one back to a draft, until the employee has confirmed it. */
  reopen: boolean;
  remove: boolean;
  acknowledge: boolean;
}

/**
 * A draft is only for whoever writes reviews. A shared one is also for whoever reads them, and for the employee. Nobody
 * writes, changes or reads the private note of their own review, whatever else they hold.
 */
export function rightsOn(
  reader: ReviewReader,
  state: ReviewState,
): ReviewRights {
  const shared = state === "SHARED" || state === "READ";
  const write = reader.write && !reader.own;
  return {
    see: reader.own
      ? reader.ownRight && shared
      : write
        ? state !== "NONE"
        : reader.read && shared,
    seePrivate: !reader.own && (write || reader.read),
    write: write && !shared,
    reopen: write && state === "SHARED",
    remove: write && state === "DRAFT",
    acknowledge: reader.own && reader.ownRight && state === "SHARED",
  };
}

/** The state that a reader is told: a draft about oneself is not mentioned. */
export function toldState(own: boolean, state: ReviewState): ReviewState {
  return own && state === "DRAFT" ? "NONE" : state;
}

// What the club already knows about the month. Null: not counted, or not for this reader. A percentage of the sales
// target, never an amount.
export interface ReviewFacts {
  /** The last day counted. */
  through: string;
  attendance: {
    days: number;
    present: number;
    absent: number;
    onLeave: number;
    lateDays: number;
    lateMinutes: number;
    workedMinutes: number;
  } | null;
  tasks: {
    done: number;
    /** Of the finished ones, how many had a day, and how many of those were finished by it. */
    withDay: number;
    onTime: number;
    overdue: number;
  } | null;
  target: { percent: number; reached: boolean } | null;
  /** Completed trainer sessions; null for somebody who is not a trainer. */
  sessions: number | null;
  warnings: number | null;
}
export type FactPart = Exclude<keyof ReviewFacts, "through">;
export const FACT_PARTS: readonly FactPart[] = [
  "attendance",
  "tasks",
  "target",
  "sessions",
  "warnings",
];

/** Leaves out what the settings hide and what this reader may not see elsewhere. */
export function keepFacts(
  facts: ReviewFacts,
  allowed: (part: FactPart) => boolean,
): ReviewFacts {
  const kept = { ...facts };
  for (const part of FACT_PARTS) if (!allowed(part)) kept[part] = null;
  return kept;
}
