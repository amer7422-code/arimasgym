import type { Prisma } from "@prisma/client";
import { toDbDate, todayIn } from "../common/dates";
import { ZERO } from "../common/money";
import { branchSales } from "../reports/seller-sales";
import {
  monthSpan,
  progressOf,
  soldOf,
  type TargetCounts,
} from "./targets.rules";

// SALES-TEAM-01: how the bonus of a reached sales target reaches a payslip, the way a trainer's does
// (trainer-bonus-payroll.ts). PayrollService calls these inside its own transaction while it calculates, reviews and
// approves a month; the ledger entry and the payment stay as they are. Nothing else writes sales_target_bonuses.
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
  sellerId: string;
  sold: Prisma.Decimal;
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
  const { month, currency } = payroll;
  const span = monthSpan(month);
  const targets = await tx.salesTarget.findMany({
    where: {
      sellerId: { in: [...userIds] },
      month: toDbDate(span.from),
      currency,
      bonus: { not: null },
    },
    include: { branch: { select: { id: true, timezone: true } } },
    orderBy: { id: "asc" },
  });
  const earned: Earned[] = [];
  for (const branch of new Map(
    targets.map((one) => [one.branchId, one.branch]),
  ).values()) {
    const today = todayIn(branch.timezone, now);
    // Decided once its month is over, by the branch's own clock.
    if (month >= today.slice(0, 7)) continue;
    const sales = await branchSales(tx, branch.id, span.from, span.to);
    for (const target of targets) {
      if (target.branchId !== branch.id || !target.sellerId || !target.bonus)
        continue;
      const { counted } = soldOf(
        sales,
        month,
        currency,
        target.counts as TargetCounts,
        target.sellerId,
      );
      if (progressOf(target.amount, counted, month, today).status === "REACHED")
        earned.push({
          targetId: target.id,
          sellerId: target.sellerId,
          sold: counted,
          amount: target.bonus,
        });
    }
  }
  return earned;
}

/** Before a month is calculated: one calculation of bonuses at a time, and what this month held before is free again. */
export async function freeSalesBonuses(
  tx: Tx,
  periodId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended('sales-bonuses', 0))) AS "bonuses_lock"`;
  await tx.salesTargetBonus.deleteMany({ where: { slip: { periodId } } });
}

/** Gives each payslip the bonuses its person reached in the month, and returns what each one got. */
export async function claimSalesBonuses(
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
  const held = await tx.salesTargetBonus.findMany({
    where: { targetId: { in: earned.map((one) => one.targetId) } },
    select: { targetId: true },
  });
  const entries: Prisma.SalesTargetBonusCreateManyInput[] = [];
  for (const one of earned) {
    const payrollSlipId = slipOf.get(one.sellerId);
    if (!payrollSlipId || held.some((row) => row.targetId === one.targetId))
      continue;
    entries.push({
      targetId: one.targetId,
      payrollSlipId,
      sold: one.sold,
      amount: one.amount,
    });
    given.set(
      payrollSlipId,
      (given.get(payrollSlipId) ?? ZERO).plus(one.amount),
    );
  }
  if (entries.length > 0)
    await tx.salesTargetBonus.createMany({ data: entries });
  return given;
}

/** Whether a target was reached, or fell back, since the month was calculated. */
export async function salesBonusesChanged(
  tx: Tx,
  period: PayrollMonth & { id: string },
  now: Date,
): Promise<boolean> {
  const slips = await tx.payrollSlip.findMany({
    where: { periodId: period.id },
    select: {
      employeeProfile: { select: { userId: true } },
      salesBonuses: { select: { targetId: true } },
    },
  });
  const users = slips.flatMap(({ employeeProfile }) =>
    employeeProfile.userId ? [employeeProfile.userId] : [],
  );
  const earned = await earnedIn(tx, period, users, now);
  const elsewhere = new Set(
    (
      await tx.salesTargetBonus.findMany({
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
    slip.salesBonuses.map((one) => one.targetId),
  );
  return (
    found.length !== expected.size || found.some((id) => !expected.has(id))
  );
}
