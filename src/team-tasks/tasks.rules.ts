// TASKS-01: the rules of team tasks that need no database, so tests read them directly.

export const TASK_PRIORITIES = ["NORMAL", "URGENT"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = [
  "TODO",
  "IN_PROGRESS",
  "DONE",
  "CANCELLED",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const OPEN_STATUSES: TaskStatus[] = ["TODO", "IN_PROGRESS"];
export const CLOSED_STATUSES: TaskStatus[] = ["DONE", "CANCELLED"];
/** Where a task can be taken; it is TODO only once, when it is written. */
export const NEXT_STATUSES = ["IN_PROGRESS", "DONE", "CANCELLED"] as const;
export type NextStatus = (typeof NEXT_STATUSES)[number];

export const TASK_REPEATS = ["NONE", "DAILY", "WEEKLY", "MONTHLY"] as const;
export type TaskRepeat = (typeof TASK_REPEATS)[number];

export type TaskEventType =
  "CREATED" | "EDITED" | "NOTE" | "STATUS" | "ASSIGNED";

export const MAX_STEPS = 30;
/** The days behind today that the comparison of the team covers, today included. */
export const TEAM_DAYS = 30;

export const isClosed = (status: string): boolean =>
  status === "DONE" || status === "CANCELLED";

export function isOverdue(
  status: string,
  dueOn: string | null,
  today: string,
): boolean {
  return !isClosed(status) && dueOn !== null && dueOn < today;
}

const DAY_MS = 86_400_000;
const iso = (time: number): string => new Date(time).toISOString().slice(0, 10);

/** The same day of the next month, or that month's last day when it is shorter. */
function nextMonth(day: string, dayOfMonth: number): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return iso(Date.UTC(year, month, Math.min(dayOfMonth, last)));
}

/** The next day of a repeating task: the first after the one that was due, and never one that has passed. */
export function nextDueOn(
  repeat: Exclude<TaskRepeat, "NONE">,
  dayOfMonth: number | null,
  dueOn: string,
  today: string,
): string {
  if (repeat === "MONTHLY") {
    const day = dayOfMonth ?? Number(dueOn.slice(8, 10));
    let next = nextMonth(dueOn, day);
    while (next < today) next = nextMonth(next, day);
    return next;
  }
  const every = (repeat === "DAILY" ? 1 : 7) * DAY_MS;
  const due = Date.parse(`${dueOn}T00:00:00Z`);
  const behind = Date.parse(`${today}T00:00:00Z`) - due;
  return iso(due + Math.max(1, Math.ceil(behind / every)) * every);
}

export type StatusCheck =
  { ok: true; reopens: boolean } | { ok: false; reason: string };

/** Cancelling says why; everything else needs no words. */
export function checkStatusChange(
  from: string,
  to: NextStatus,
  note: string | null | undefined,
): StatusCheck {
  if (from === to)
    return { ok: false, reason: "The task already has this status" };
  if (isClosed(from) && to !== "IN_PROGRESS")
    return { ok: false, reason: "Reopen the task before changing it" };
  if (to === "CANCELLED" && !note)
    return { ok: false, reason: "Write why the task is cancelled" };
  return { ok: true, reopens: isClosed(from) };
}

export interface Reader {
  userId: string;
  /** task.create at the branch. */
  create: boolean;
  /** task.read at the branch. */
  read: boolean;
  /** task.manage at the branch. */
  manage: boolean;
}
export interface TaskOwners {
  status: string;
  createdById: string;
  assignedToId: string | null;
}
export interface TaskRights {
  see: boolean;
  /** Change its words, day, steps and repeating. */
  edit: boolean;
  /** Give it to anybody, or take it back. */
  assign: boolean;
  /** Start it, tick its steps and finish it. */
  work: boolean;
  cancel: boolean;
  reopen: boolean;
  note: boolean;
}

const NO_RIGHTS: TaskRights = {
  see: false,
  edit: false,
  assign: false,
  work: false,
  cancel: false,
  reopen: false,
  note: false,
};

/** A task nobody has is the whole team's: whoever has this section sees it and may take it. */
export function rightsOn(reader: Reader, row: TaskOwners): TaskRights {
  const closed = isClosed(row.status);
  const free = row.assignedToId === null;
  const wrote = reader.create && row.createdById === reader.userId;
  const mine =
    (reader.create || reader.read) && row.assignedToId === reader.userId;
  const team = reader.create && free && !closed;
  if (!reader.read && !reader.manage && !wrote && !mine && !team)
    return NO_RIGHTS;
  const work = reader.manage || mine || team;
  // Whoever wrote a task changes it until somebody else has it.
  const own = reader.manage || (wrote && (free || mine));
  return {
    see: true,
    edit: own && !closed,
    assign: reader.manage && !closed,
    work: work && !closed,
    cancel: own && !closed,
    reopen: closed && (own || (mine && row.status === "DONE")),
    note: work || wrote,
  };
}
