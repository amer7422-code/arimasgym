// CARE-01: the rules of complaints and suggestions that need no database, so tests read them directly.

export const FEEDBACK_KINDS = ["COMPLAINT", "SUGGESTION"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_CATEGORIES = [
  "CLEANLINESS",
  "EQUIPMENT",
  "CROWDING",
  "TRAINING",
  "STAFF",
  "SUBSCRIPTION",
  "PAYMENT",
  "SERVICES",
  "OTHER",
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
/** What a member of the staff did or did not do: the only categories where naming them can be asked for. */
export const ABOUT_PEOPLE: readonly FeedbackCategory[] = ["TRAINING", "STAFF"];

export const FEEDBACK_PRIORITIES = ["NORMAL", "URGENT"] as const;
export type FeedbackPriority = (typeof FEEDBACK_PRIORITIES)[number];

export const FEEDBACK_STATUSES = [
  "NEW",
  "IN_PROGRESS",
  "RESOLVED",
  "DECLINED",
] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export const OPEN_STATUSES: FeedbackStatus[] = ["NEW", "IN_PROGRESS"];
export const CLOSED_STATUSES: FeedbackStatus[] = ["RESOLVED", "DECLINED"];
/** Where a case can be taken; it becomes NEW only once, when it is written. */
export const NEXT_STATUSES = ["IN_PROGRESS", "RESOLVED", "DECLINED"] as const;
export type NextStatus = (typeof NEXT_STATUSES)[number];

export type FeedbackEventType =
  "CREATED" | "EDITED" | "NOTE" | "STATUS" | "ASSIGNED" | "RATED";

/** A member writes at most this many in the member app in 24 hours. */
export const MEMBER_DAILY_LIMIT = 5;
/** The longest period the figures cover. */
export const MAX_PERIOD_DAYS = 366;

export const isClosed = (status: string): boolean =>
  status === "RESOLVED" || status === "DECLINED";

export function isOverdue(
  status: string,
  dueOn: string | null,
  today: string,
): boolean {
  return !isClosed(status) && dueOn !== null && dueOn < today;
}

export type StatusCheck =
  { ok: true; reopens: boolean } | { ok: false; reason: string };

/** Closing says how it ended and reopening says why; starting work needs no words. */
export function checkStatusChange(
  from: string,
  to: NextStatus,
  note: string | null | undefined,
): StatusCheck {
  if (from === to)
    return { ok: false, reason: "The case already has this status" };
  if (isClosed(from) && to !== "IN_PROGRESS")
    return { ok: false, reason: "Reopen the case before changing its answer" };
  if (isClosed(from) && !note)
    return { ok: false, reason: "Write why the case is reopened" };
  if (isClosed(to) && !note)
    return { ok: false, reason: "Write how the case was answered" };
  return { ok: true, reopens: isClosed(from) };
}

export interface Reader {
  userId: string;
  /** feedback.create at the branch. */
  create: boolean;
  /** feedback.read at the branch. */
  read: boolean;
  /** feedback.manage at the branch. */
  manage: boolean;
}
export interface CaseOwners {
  status: string;
  rating: number | null;
  aboutUserId: string | null;
  createdById: string | null;
  assignedToId: string | null;
}
export interface CaseRights {
  see: boolean;
  /** Classify it, name the staff member it is about, set the day and choose who handles it. */
  manage: boolean;
  /** Start it and close it. */
  work: boolean;
  reopen: boolean;
  note: boolean;
  rate: boolean;
}

const NO_RIGHTS: CaseRights = {
  see: false,
  manage: false,
  work: false,
  reopen: false,
  note: false,
  rate: false,
};

/** Nobody sees a case about themselves. Without the branch's list, one's own cases and those one was given. */
export function rightsOn(reader: Reader, row: CaseOwners): CaseRights {
  if (row.aboutUserId === reader.userId) return NO_RIGHTS;
  const wrote = reader.create && row.createdById === reader.userId;
  const handles =
    (reader.create || reader.read) && row.assignedToId === reader.userId;
  if (!reader.read && !reader.manage && !wrote && !handles) return NO_RIGHTS;
  const closed = isClosed(row.status);
  const work = reader.manage || handles;
  return {
    see: true,
    manage: reader.manage && !closed,
    work: work && !closed,
    reopen: reader.manage && closed,
    note: work || wrote,
    rate: closed && row.rating === null && (work || wrote),
  };
}

const DAY_MS = 86_400_000;

/** One decimal; null when nothing was closed. */
export function averageDays(
  rows: readonly { createdAt: Date; closedAt: Date | null }[],
): number | null {
  const closed = rows.filter(
    (r): r is { createdAt: Date; closedAt: Date } => r.closedAt !== null,
  );
  if (closed.length === 0) return null;
  const total = closed.reduce(
    (sum, r) => sum + (r.closedAt.getTime() - r.createdAt.getTime()),
    0,
  );
  return Math.round((total / closed.length / DAY_MS) * 10) / 10;
}

export interface CategoryCount {
  category: FeedbackCategory;
  complaints: number;
  suggestions: number;
  open: number;
}

/** The categories that have any, the largest first. */
export function countByCategory(
  rows: readonly { category: string; kind: string; status: string }[],
): CategoryCount[] {
  return FEEDBACK_CATEGORIES.map((category) => {
    const here = rows.filter((r) => r.category === category);
    const complaints = here.filter((r) => r.kind === "COMPLAINT").length;
    return {
      category,
      complaints,
      suggestions: here.length - complaints,
      open: here.filter((r) => !isClosed(r.status)).length,
    };
  })
    .filter((c) => c.complaints + c.suggestions > 0)
    .sort(
      (a, b) => b.complaints + b.suggestions - (a.complaints + a.suggestions),
    );
}
