import {
  daysLeftIn,
  monthSpan,
  type TargetStatus,
} from "../targets/targets.rules";

// TRN-TARGETS-01: the sums behind a trainer's monthly target. Nothing here reads the database, and nothing but the target
// itself is stored: what was done is always counted from the recorded sessions and the subscriptions.

/** The most sessions a target can ask for in a month. */
export const MAX_SESSIONS = 2000;

/** What a trainer is asked for in a month. */
export interface TrainerGoal {
  sessions: number;
  /** Of the subscriptions that end in the month, how many percent should be renewed. Null: sessions only. */
  renewalPercent: number | null;
}

/** What a trainer did in a month, counted as their monthly report counts it. */
export interface TrainerDone {
  sessions: number;
  /** Subscriptions of their members that ended. */
  ended: number;
  /** The members among them who have a later subscription by now. */
  renewed: number;
}

export const NOTHING_DONE: TrainerDone = { sessions: 0, ended: 0, renewed: 0 };

export interface TrainerProgress {
  status: TargetStatus;
  /** Whole percent of the part that is furthest from its target, never rounded up: 100 means that all of it is reached. */
  percent: number;
  sessionsPercent: number;
  /** Null without a renewal target, and while nobody's subscription has ended: then the sessions decide alone. */
  renewalShare: number | null;
  renewalReached: boolean | null;
  /** Sessions still to give. */
  remaining: number;
  /** What an even pace would have given by the end of yesterday. */
  expected: number;
  /** What each day left has to give, with one decimal; null once reached, or when no day is left. */
  perDay: number | null;
  daysLeft: number;
}

const share = (part: number, whole: number): number =>
  Math.floor((part * 100) / whole);

/** Of the subscriptions that ended, how many percent were renewed; null when none has. */
export const renewalShareOf = (
  done: Pick<TrainerDone, "ended" | "renewed">,
): number | null => (done.ended > 0 ? share(done.renewed, done.ended) : null);

export function trainerProgress(
  goal: TrainerGoal,
  done: TrainerDone,
  month: string,
  today: string,
): TrainerProgress {
  const { days } = monthSpan(month);
  const daysLeft = daysLeftIn(month, today);
  const expected = Math.floor((goal.sessions * (days - daysLeft)) / days);
  const enough = done.sessions >= goal.sessions;
  const remaining = Math.max(0, goal.sessions - done.sessions);
  const sessionsPercent = share(done.sessions, goal.sessions);

  const wanted =
    goal.renewalPercent !== null && done.ended > 0 ? goal.renewalPercent : null;
  // Compared in whole numbers, so that two of three is never taken for 67%.
  const renewalReached =
    wanted === null ? null : done.renewed * 100 >= wanted * done.ended;
  const renewalPart =
    wanted === null
      ? null
      : Math.floor((done.renewed * 10_000) / (wanted * done.ended));

  const reached = enough && renewalReached !== false;
  return {
    status: reached
      ? "REACHED"
      : month > today.slice(0, 7)
        ? "NOT_STARTED"
        : daysLeft === 0
          ? "MISSED"
          : done.sessions >= expected && renewalReached !== false
            ? "ON_TRACK"
            : "BEHIND",
    percent: Math.min(sessionsPercent, renewalPart ?? sessionsPercent),
    sessionsPercent,
    renewalShare: wanted === null ? null : renewalShareOf(done),
    renewalReached,
    remaining,
    expected,
    perDay:
      enough || daysLeft === 0
        ? null
        : Math.ceil((remaining * 10) / daysLeft) / 10,
    daysLeft,
  };
}

/** A bonus is decided once its month is over, by the branch's own clock. */
export const bonusEarned = (
  goal: TrainerGoal,
  done: TrainerDone,
  month: string,
  today: string,
): boolean =>
  month < today.slice(0, 7) &&
  trainerProgress(goal, done, month, today).status === "REACHED";

export interface Ranked<T> {
  rank: number;
  row: T;
}

/** The best first. Two with the same share and the same sessions stand on the same place, and the next one after both. */
export function ranked<T>(
  rows: readonly T[],
  of: (row: T) => { percent: number; sessions: number; name: string },
): Ranked<T>[] {
  const sorted = [...rows].sort((a, b) => {
    const [x, y] = [of(a), of(b)];
    return (
      y.percent - x.percent ||
      y.sessions - x.sessions ||
      x.name.localeCompare(y.name, "ar")
    );
  });
  const places: Ranked<T>[] = [];
  for (const [index, row] of sorted.entries()) {
    const before = places[index - 1];
    const same =
      before &&
      of(before.row).percent === of(row).percent &&
      of(before.row).sessions === of(row).sessions;
    places.push({ rank: same ? before.rank : index + 1, row });
  }
  return places;
}
