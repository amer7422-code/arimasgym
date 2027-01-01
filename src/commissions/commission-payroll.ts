import type { Prisma } from "@prisma/client";
import { ZERO } from "../common/money";
import { shiftMonth } from "../targets/targets.rules";
import { commissionEvents, loadRates, monthDate } from "./commission-events";
import {
  commissionOf,
  MONTHS_BACK,
  monthsStillOpen,
} from "./commissions.rules";

// COMM-01: how commissions reach a payslip. PayrollService calls these two while it calculates a month, inside its own
// transaction; approval, the ledger entry and the payment stay as they are. Nothing else writes commission_entries.

type Tx = Prisma.TransactionClient;

/**
 * Before a month is calculated: one calculation of commissions at a time in the whole club, and what this month held
 * before is free again.
 */
export async function freeCommissions(tx: Tx, periodId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended('commissions', 0))) AS "commissions_lock"`;
  await tx.commissionEntry.deleteMany({ where: { slip: { periodId } } });
}

/**
 * Gives each payslip the commissions of its person that no payslip holds yet: this month's, and older ones up to a year
 * back whose own month is approved already or never was calculated. From every branch, in the currency of the payroll.
 * Returns what each payslip earned; one without any is left out.
 */
export async function claimCommissions(
  tx: Tx,
  payroll: {
    branchId: string;
    month: string;
    currency: string;
    slips: readonly { id: string; userId: string | null }[];
  },
): Promise<Map<string, Prisma.Decimal>> {
  const earned = new Map<string, Prisma.Decimal>();
  const slipOf = new Map<string, string>();
  for (const slip of payroll.slips)
    if (slip.userId) slipOf.set(slip.userId, slip.id);
  const rates = await loadRates(tx);
  // Nobody ever switched commissions on: nothing to look for.
  if (rates.length === 0 || slipOf.size === 0) return earned;
  const from = shiftMonth(payroll.month, 1 - MONTHS_BACK);
  const [events, periods] = await Promise.all([
    commissionEvents(tx, {
      from,
      to: payroll.month,
      since: from,
      userIds: [...slipOf.keys()],
    }),
    tx.payrollPeriod.findMany({
      where: { branchId: payroll.branchId },
      select: { year: true, month: true, status: true },
    }),
  ]);
  const open = new Set(
    monthsStillOpen(
      payroll.month,
      periods.map((one) => ({
        month: `${one.year}-${String(one.month).padStart(2, "0")}`,
        approved: one.status === "APPROVED" || one.status === "CLOSED",
      })),
    ),
  );
  const entries: Prisma.CommissionEntryCreateManyInput[] = [];
  for (const event of events) {
    const payrollSlipId = slipOf.get(event.userId);
    if (!payrollSlipId || event.state !== "WAITING" || open.has(event.month))
      continue;
    const commission = commissionOf(event, rates);
    if (!commission || commission.currency !== payroll.currency) continue;
    entries.push({
      payrollSlipId,
      userId: event.userId,
      branchId: event.branchId,
      month: monthDate(event.month),
      kind: event.kind,
      sourceType: event.source,
      sourceId: event.sourceId,
      base: event.base,
      rate: commission.rate,
      amount: commission.amount,
      currency: commission.currency,
      occurredAt: event.at,
    });
    earned.set(
      payrollSlipId,
      (earned.get(payrollSlipId) ?? ZERO).plus(commission.amount),
    );
  }
  if (entries.length > 0)
    await tx.commissionEntry.createMany({ data: entries });
  return earned;
}
