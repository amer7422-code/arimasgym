import type { Prisma } from "@prisma/client";
import { fromDbDate, toDbDate } from "../common/dates";
import type { PrismaService } from "../prisma/prisma.service";
import { monthSpan, shiftMonth } from "../targets/targets.rules";
import {
  endedSubscriptions,
  trainerSessions,
} from "../trainers/trainer-figures";
import {
  NOTHING_DONE,
  type TrainerDone,
  type TrainerGoal,
} from "./trainer-targets.rules";

// TRN-TARGETS-01: what each trainer did in each month, for the page, the bell and the payslip alike.

type Db = Prisma.TransactionClient | PrismaService;

export const monthDate = (month: string): Date => toDbDate(`${month}-01`);
export const monthOf = (date: Date): string => fromDbDate(date).slice(0, 7);

export const goalOf = (target: {
  sessions: number;
  renewalPercent: number | null;
}): TrainerGoal => ({
  sessions: target.sessions,
  renewalPercent: target.renewalPercent,
});

export type DoneBy = (trainerId: string, month: string) => TrainerDone;

/** The sessions and renewals of these trainers at one branch, from one month to another, both included. */
export async function doneByMonth(
  db: Db,
  branch: { id: string; timezone: string },
  trainerIds: readonly string[],
  from: string,
  to: string,
  today: string,
): Promise<DoneBy> {
  const first = monthSpan(from).from;
  const next = monthSpan(shiftMonth(to, 1)).from;
  const [sessions, ended] = await Promise.all([
    trainerSessions(db, branch, trainerIds, first, next),
    // A subscription has ended once its last day has passed.
    endedSubscriptions(
      db,
      branch.id,
      trainerIds,
      first,
      next < today ? next : today,
    ),
  ]);
  const found = new Map<string, TrainerDone>();
  const at = (trainerId: string, date: string): TrainerDone => {
    const key = `${trainerId}:${date.slice(0, 7)}`;
    const done = found.get(key) ?? { ...NOTHING_DONE };
    found.set(key, done);
    return done;
  };
  for (const row of sessions)
    if (!row.takenBack) at(row.trainerId, row.date).sessions += 1;
  for (const row of ended) {
    const done = at(row.trainerId, row.endDate);
    done.ended += 1;
    if (row.renewed) done.renewed += 1;
  }
  return (trainerId, month) =>
    found.get(`${trainerId}:${month}`) ?? NOTHING_DONE;
}
