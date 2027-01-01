import type { Prisma } from "@prisma/client";
import { todayIn } from "../common/dates";
import { ZERO } from "../common/money";
import { doneByMonth, goalOf, monthDate } from "./trainer-month";
import { bonusEarned, type TrainerDone } from "./trainer-targets.rules";

// TRN-TARGETS-01: how a bonus reaches a payslip. PayrollService calls these inside its own transaction while it calculates,
// reviews and approves a month; the ledger entry and the payment stay as they are. Nothing else writes
// trainer_target_bonuses.
//
// A payroll month pays the targets of that month and no other. They are decided once the month is over, and payroll cannot
// approve it before then, so none is missed: a month calculated early asks to be calculated again.

type Tx = Prisma.TransactionClient;

interface PayrollMonth {
  /** YYYY-MM */
  month: string;
  currency: string;
}
interface Earned {
  targetId: string;
  trainerId: string;
  done: TrainerDone;
  amount: Prisma.Decimal;
}

/** The bonuses of a month that these people reached, at every branch they have a target at, in the payroll's currency. */
async function earnedIn(
  tx: Tx,
  payroll: PayrollMonth,
  userIds: readonly string[],
  now: Date,
): Promise<Earned[]> {
  if (userIds.length === 0) return [];
  const targets = await tx.trainerTarget.findMany({
    where: {
      trainerId: { in: [...userIds] },
      month: monthDate(payroll.month),
      currency: payroll.currency,
      bonus: { not: null },
    },
    include: { branch: { select: { id: true, timezone: true } } },
    orderBy: { id: "asc" },
  });
  const earned: Earned[] = [];
  for (const branch of new Map(
    targets.map((one) => [one.branchId, one.branch]),
  ).values()) {
    const here = targets.filter((one) => one.branchId === branch.id);
    const today = todayIn(branch.timezone, now);
    const doneBy = await doneByMonth(
      tx,
      branch,
      here.map((one) => one.trainerId),
      payroll.month,
      payroll.month,
      today,
    );
    for (const target of here) {
      const done = doneBy(target.trainerId, payroll.month);
      if (
        target.bonus &&
        bonusEarned(goalOf(target), done, payroll.month, today)
      )
        earned.push({
          targetId: target.id,
          trainerId: target.trainerId,
          done,
          amount: target.bonus,
        });
    }
  }
  return earned;
}

/** Before a month is calculated: one calculation of bonuses at a time, and what this month held before is free again. */
export async function freeTrainerBonuses(
  tx: Tx,
  periodId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended('trainer-bonuses', 0))) AS "bonuses_lock"`;
  await tx.trainerTargetBonus.deleteMany({ where: { slip: { periodId } } });
}

/** Gives each payslip the bonuses its person reached in the month, and returns what each one got. */
export async function claimTrainerBonuses(
  tx: Tx,
  payroll: PayrollMonth & {
    slips: readonly { id: string; userId: string | null }[];
  },
  now: Date,
): Promise<Map<string, Prisma.Decimal>> {
  const given = new Map<string, Prisma.Decimal>();
  const slipOf = new Map<string, string>();
  for (const slip of payroll.slips)
    if (slip.userId) slipOf.set(slip.userId, slip.id);
  const earned = await earnedIn(tx, payroll, [...slipOf.keys()], now);
  if (earned.length === 0) return given;
  // Somebody who moved between two paying branches: the payslip that holds it keeps it.
  const held = await tx.trainerTargetBonus.findMany({
    where: { targetId: { in: earned.map((one) => one.targetId) } },
    select: { targetId: true },
  });
  const entries: Prisma.TrainerTargetBonusCreateManyInput[] = [];
  for (const one of earned) {
    const payrollSlipId = slipOf.get(one.trainerId);
    if (!payrollSlipId || held.some((row) => row.targetId === one.targetId))
      continue;
    entries.push({
      targetId: one.targetId,
      payrollSlipId,
      sessions: one.done.sessions,
      ended: one.done.ended,
      renewed: one.done.renewed,
      amount: one.amount,
    });
    given.set(
      payrollSlipId,
      (given.get(payrollSlipId) ?? ZERO).plus(one.amount),
    );
  }
  if (entries.length > 0)
    await tx.trainerTargetBonus.createMany({ data: entries });
  return given;
}

/** Whether a target was reached, or fell back, since the month was calculated. */
export async function trainerBonusesChanged(
  tx: Tx,
  period: PayrollMonth & { id: string },
  now: Date,
): Promise<boolean> {
  const slips = await tx.payrollSlip.findMany({
    where: { periodId: period.id },
    select: {
      employeeProfile: { select: { userId: true } },
      trainerBonuses: { select: { targetId: true } },
    },
  });
  const users = slips.flatMap(({ employeeProfile }) =>
    employeeProfile.userId ? [employeeProfile.userId] : [],
  );
  const earned = await earnedIn(tx, period, users, now);
  const elsewhere = new Set(
    (
      await tx.trainerTargetBonus.findMany({
        where: {
          targetId: { in: earned.map((one) => one.targetId) },
          slip: { periodId: { not: period.id } },
        },
        select: { targetId: true },
      })
    ).map((row) => row.targetId),
  );
  const expected = new Set(
    earned.map((one) => one.targetId).filter((id) => !elsewhere.has(id)),
  );
  const found = slips.flatMap((slip) =>
    slip.trainerBonuses.map((one) => one.targetId),
  );
  return (
    found.length !== expected.size || found.some((id) => !expected.has(id))
  );
}
