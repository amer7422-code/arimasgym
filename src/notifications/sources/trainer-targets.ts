import { toDbDate, todayIn } from "../../common/dates";
import {
  doneByMonth,
  goalOf,
  monthDate,
} from "../../trainer-targets/trainer-month";
import { trainerProgress } from "../../trainer-targets/trainer-targets.rules";
import { daysLeftIn, shiftMonth } from "../../targets/targets.rules";
import {
  UUID_PATTERN,
  type NotificationCard,
  type NotificationSource,
} from "./types";

// TRN-TARGETS-01: trainers' targets, under the same switch as the sales targets. The bell says a percentage, a number of
// trainers and the days left, never a bonus. Sessions are read only where this month has a target, so a club without
// targets costs one small query.

/** Being behind is said in the last days only, when there is still time. */
const LAST_DAYS = 7;
/** A month without targets is said in its first days, and only where the month before had some. */
const FIRST_DAYS = 10;

/** The reader's own target: reached, or behind in the last days of the month. */
export const ownTrainerTargetSource: NotificationSource = {
  id: "targets.trainer_own",
  receiveKind: "targets",
  screen: "trainer.target.own",
  keyPattern: `targets\\.(?:trainer_reached|trainer_behind):${UUID_PATTERN}`,
  async collect({ prisma, branches, now, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const month = today.slice(0, 7);
      const target = await prisma.trainerTarget.findUnique({
        where: {
          branchId_trainerId_month: {
            branchId: branch.id,
            trainerId: readerId,
            month: monthDate(month),
          },
        },
      });
      if (!target) continue;
      const doneBy = await doneByMonth(
        prisma,
        branch,
        [readerId],
        month,
        month,
        today,
      );
      const { status, percent, daysLeft } = trainerProgress(
        goalOf(target),
        doneBy(readerId, month),
        month,
        today,
      );
      const reached = status === "REACHED";
      if (!reached && (status !== "BEHIND" || daysLeft > LAST_DAYS)) continue;
      const kind = reached
        ? "targets.trainer_reached"
        : "targets.trainer_behind";
      items.push({
        key: `${kind}:${target.id}`,
        kind,
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: toDbDate(today).toISOString(),
        percent,
        daysLeft,
      });
    }
    return items;
  },
};

/** How many trainers are behind in the last days of the month, for whoever sees every trainer's target. */
export const trainersBehindSource: NotificationSource = {
  id: "targets.trainers_behind",
  receiveKind: "targets",
  screen: "trainer.target.read",
  keyPattern: `targets\\.trainers_behind:${UUID_PATTERN}:\\d{4}-\\d{2}:\\d{1,4}`,
  async collect({ prisma, branches, now, readerId }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const month = today.slice(0, 7);
      const daysLeft = daysLeftIn(month, today);
      if (daysLeft > LAST_DAYS) continue;
      const targets = await prisma.trainerTarget.findMany({
        where: {
          branchId: branch.id,
          month: monthDate(month),
          // One's own has a card of its own.
          trainerId: { not: readerId },
        },
      });
      if (targets.length === 0) continue;
      const doneBy = await doneByMonth(
        prisma,
        branch,
        targets.map((one) => one.trainerId),
        month,
        month,
        today,
      );
      const count = targets.filter(
        (one) =>
          trainerProgress(
            goalOf(one),
            doneBy(one.trainerId, month),
            month,
            today,
          ).status === "BEHIND",
      ).length;
      if (count === 0) continue;
      items.push({
        key: `targets.trainers_behind:${branch.id}:${month}:${count}`,
        kind: "targets.trainers_behind",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: toDbDate(today).toISOString(),
        count,
        daysLeft,
      });
    }
    return items;
  },
};

/** A new month without targets, for whoever writes them. */
export const trainerTargetsNotSetSource: NotificationSource = {
  id: "targets.trainers_not_set",
  receiveKind: "targets",
  screen: "trainer.target.manage",
  keyPattern: `targets\\.trainers_not_set:${UUID_PATTERN}:\\d{4}-\\d{2}`,
  async collect({ prisma, branches, now }) {
    const items: NotificationCard[] = [];
    for (const branch of branches) {
      const today = todayIn(branch.timezone, now);
      const month = today.slice(0, 7);
      if (Number(today.slice(8, 10)) > FIRST_DAYS) continue;
      const [written, before] = await Promise.all(
        [month, shiftMonth(month, -1)].map((one) =>
          prisma.trainerTarget.count({
            where: { branchId: branch.id, month: monthDate(one) },
          }),
        ),
      );
      if (written || !before) continue;
      items.push({
        key: `targets.trainers_not_set:${branch.id}:${month}`,
        kind: "targets.trainers_not_set",
        category: "team",
        branchId: branch.id,
        branchName: branch.name,
        at: monthDate(month).toISOString(),
      });
    }
    return items;
  },
};
