import type { PermitKind } from "../permits";

// SHIFT-SWAP-01: the rules of shift swaps and time permits, kept apart from the database so they are tested alone.

export const SWAP_KINDS = ["SWAP", "COVER"] as const;
export type SwapKind = (typeof SWAP_KINDS)[number];

export const SWAP_STATUSES = [
  "WAITING_COLLEAGUE",
  "WAITING_MANAGER",
  "APPROVED",
  "DECLINED",
  "REJECTED",
  "CANCELLED",
] as const;
export type SwapStatus = (typeof SWAP_STATUSES)[number];
export const OPEN_SWAPS: SwapStatus[] = [
  "WAITING_COLLEAGUE",
  "WAITING_MANAGER",
];

export const PERMIT_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

// How far ahead a person sees the shifts they can ask about.
export const AHEAD_DAYS = 28;
// A permit may be written after the day (a sudden errand), but not long after.
export const PERMIT_BACK_DAYS = 7;
export const PERMIT_AHEAD_DAYS = 62;

export interface Slot {
  id: string;
  workDate: string;
  startsAt: Date;
  endsAt: Date;
}

/** What decides whether a person can take a shift: their shifts at every branch, their days here and their leave. */
export interface PersonTime {
  shifts: Slot[];
  placements: { startsOn: string; endsOn: string | null }[];
  leaveDates: ReadonlySet<string>;
}

export type Obstacle = "NOT_PLACED" | "ON_LEAVE" | "BUSY";

/** Why the person cannot work the shift, leaving out the shifts they would give away for it; null when they can. */
export function obstacleFor(
  person: PersonTime,
  shift: Slot,
  without: readonly string[],
): Obstacle | null {
  const placed = person.placements.some(
    (p) =>
      p.startsOn <= shift.workDate &&
      (p.endsOn === null || p.endsOn >= shift.workDate),
  );
  if (!placed) return "NOT_PLACED";
  if (person.leaveDates.has(shift.workDate)) return "ON_LEAVE";
  const busy = person.shifts.some(
    (s) =>
      s.id !== shift.id &&
      !without.includes(s.id) &&
      s.startsAt < shift.endsAt &&
      s.endsAt > shift.startsAt,
  );
  return busy ? "BUSY" : null;
}

/** Whether the two can exchange the shifts. whose: the one who cannot take the other's. */
export function exchangeObstacle(
  mine: { person: PersonTime; shift: Slot },
  theirs: { person: PersonTime; shift: Slot | null },
): { whose: "COLLEAGUE" | "REQUESTER"; obstacle: Obstacle } | null {
  const forThem = obstacleFor(
    theirs.person,
    mine.shift,
    theirs.shift ? [theirs.shift.id] : [],
  );
  if (forThem) return { whose: "COLLEAGUE", obstacle: forThem };
  if (!theirs.shift) return null;
  const forMe = obstacleFor(mine.person, theirs.shift, [mine.shift.id]);
  return forMe ? { whose: "REQUESTER", obstacle: forMe } : null;
}

/** The time away a permit covers, or null when it is not inside the shift, is all of it, or misses a time. */
export function permitWindow(
  kind: PermitKind,
  shift: { startsAt: Date; endsAt: Date },
  asked: { fromAt?: Date; toAt?: Date },
): { fromAt: Date; toAt: Date } | null {
  const fromAt = kind === "LATE" ? shift.startsAt : asked.fromAt;
  const toAt = kind === "EARLY" ? shift.endsAt : asked.toAt;
  if (!fromAt || !toAt) return null;
  if (Number.isNaN(fromAt.getTime()) || Number.isNaN(toAt.getTime()))
    return null;
  if (fromAt >= toAt) return null;
  if (kind !== "LATE" && fromAt <= shift.startsAt) return null;
  if (kind !== "EARLY" && toAt >= shift.endsAt) return null;
  return { fromAt, toAt };
}

export function minutesOf(window: { fromAt: Date; toAt: Date }): number {
  return Math.round((window.toAt.getTime() - window.fromAt.getTime()) / 60_000);
}

/** EXPIRED: a shift of the request started. CHANGED: the plan changed after it was asked. Only while it is open. */
export type SwapProblem = "EXPIRED" | "CHANGED";

export function swapProblem(
  row: {
    status: string;
    kind: string;
    expiresAt: Date;
    requesterId: string;
    colleagueId: string;
    shift: { employeeProfileId: string } | null;
    colleagueShift: { employeeProfileId: string } | null;
  },
  now: Date,
): SwapProblem | null {
  if (!OPEN_SWAPS.includes(row.status as SwapStatus)) return null;
  if (row.expiresAt <= now) return "EXPIRED";
  if (row.shift?.employeeProfileId !== row.requesterId) return "CHANGED";
  if (
    row.kind === "SWAP" &&
    row.colleagueShift?.employeeProfileId !== row.colleagueId
  )
    return "CHANGED";
  return null;
}

export interface SwapRights {
  accept: boolean;
  decline: boolean;
  approve: boolean;
  reject: boolean;
  cancel: boolean;
}

/** What the reader may do now. A manager who is one of the two decides nothing about it. */
export function swapRights(
  status: string,
  problem: SwapProblem | null,
  reader: { isRequester: boolean; isColleague: boolean; approves: boolean },
): SwapRights {
  const open = OPEN_SWAPS.includes(status as SwapStatus);
  const decides =
    status === "WAITING_MANAGER" &&
    reader.approves &&
    !reader.isRequester &&
    !reader.isColleague;
  return {
    accept:
      status === "WAITING_COLLEAGUE" && reader.isColleague && problem === null,
    decline: open && reader.isColleague && problem === null,
    approve: decides && problem === null,
    reject: decides,
    cancel: open && reader.isRequester,
  };
}

export interface PermitRights {
  approve: boolean;
  reject: boolean;
  cancel: boolean;
}

/** One's own permit can only be withdrawn, and only while it waits. */
export function permitRights(
  status: string,
  reader: { own: boolean; approves: boolean },
): PermitRights {
  const decides = status === "PENDING" && reader.approves && !reader.own;
  return {
    approve: decides,
    reject: decides,
    cancel: reader.own
      ? status === "PENDING"
      : reader.approves && status === "APPROVED",
  };
}

/** The first day of a day's month and of the next one. */
export function monthOf(day: string): { from: string; until: string } {
  const [year, month] = day.split("-").map(Number) as [number, number];
  const next =
    month === 12
      ? `${year + 1}-01-01`
      : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return { from: `${day.slice(0, 7)}-01`, until: next };
}
