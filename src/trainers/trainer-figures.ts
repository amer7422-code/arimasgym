import type { Prisma } from "@prisma/client";
import { fromDbDate, localMidnightUtc, toDbDate } from "../common/dates";
import type { PrismaService } from "../prisma/prisma.service";
import { branchClock } from "./trainer-rules";

// What trainers did at a branch, in one place: the trainer's monthly report (TRN-FILE-01) and the trainers' targets
// (TRN-TARGETS-01) read the same rows, so the two never say different numbers.

const COMPLETED = "TRAINING_COMPLETED";
const REVERSAL = "REVERSAL";

type Db = Prisma.TransactionClient | PrismaService;

export interface TrainerSessionRow {
  trainerId: string;
  member: { id: string; memberNo: number; fullName: string };
  /** The branch's own day. */
  date: string;
  takenBack: boolean;
}

/** The trainer sessions that were taken back, by the id of the session. */
export async function takenBackSessions(
  db: Db,
  ids: string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db.trainerSessionConsumption.findMany({
    where: { sourceType: REVERSAL, sourceReference: { in: ids } },
    select: { sourceReference: true },
  });
  return new Set(rows.map((row) => row.sourceReference!));
}

/** Every session of these trainers at the branch: recorded under their name, or taken by the door for their member. */
export async function trainerSessions(
  db: Db,
  branch: { id: string; timezone: string },
  trainerIds: readonly string[],
  from: string,
  before: string,
): Promise<TrainerSessionRow[]> {
  if (trainerIds.length === 0) return [];
  const ids = [...trainerIds];
  const rows = await db.trainerSessionConsumption.findMany({
    where: {
      branchId: branch.id,
      createdAt: {
        gte: localMidnightUtc(from, branch.timezone),
        lt: localMidnightUtc(before, branch.timezone),
      },
      OR: [
        { sourceType: COMPLETED, sourceReference: { in: ids } },
        {
          sourceType: { notIn: [COMPLETED, REVERSAL] },
          sourceReference: { in: ids },
        },
        // Taken by the door before the trainer was written on it.
        {
          sourceType: { notIn: [COMPLETED, REVERSAL] },
          sourceReference: null,
          subscription: { trainerId: { in: ids } },
        },
      ],
    },
    select: {
      id: true,
      createdAt: true,
      sourceReference: true,
      subscription: {
        select: {
          trainerId: true,
          member: { select: { id: true, memberNo: true, fullName: true } },
        },
      },
    },
  });
  const undone = await takenBackSessions(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    trainerId: row.sourceReference ?? row.subscription.trainerId ?? "",
    member: row.subscription.member,
    date: branchClock(row.createdAt, branch.timezone).date,
    takenBack: undone.has(row.id),
  }));
}

export interface EndedSubscription {
  trainerId: string;
  endDate: string;
  /** The same member has a later subscription by now. */
  renewed: boolean;
}

/** The subscriptions of these trainers' members that ended from a day on and before another, by the member's home branch. */
export async function endedSubscriptions(
  db: Db,
  branchId: string,
  trainerIds: readonly string[],
  from: string,
  before: string,
): Promise<EndedSubscription[]> {
  if (trainerIds.length === 0 || before <= from) return [];
  const ended = await db.subscription.findMany({
    where: {
      member: { homeBranchId: branchId },
      trainerId: { in: [...trainerIds] },
      status: { not: "CANCELLED" },
      endDate: { gte: toDbDate(from), lt: toDbDate(before) },
    },
    select: { memberId: true, endDate: true, trainerId: true },
  });
  if (ended.length === 0) return [];
  // The earliest first, so the map keeps each member's latest.
  const later = await db.subscription.findMany({
    where: {
      memberId: { in: [...new Set(ended.map((sub) => sub.memberId))] },
      status: { not: "CANCELLED" },
      endDate: { gt: toDbDate(from) },
    },
    select: { memberId: true, endDate: true },
    orderBy: { endDate: "asc" },
  });
  const last = new Map(later.map((row) => [row.memberId, row.endDate]));
  return ended.map((sub) => {
    const latest = last.get(sub.memberId);
    return {
      trainerId: sub.trainerId ?? "",
      endDate: fromDbDate(sub.endDate),
      renewed: Boolean(latest && latest > sub.endDate),
    };
  });
}
