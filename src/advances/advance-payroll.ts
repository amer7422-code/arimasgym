import type { Prisma } from "@prisma/client";
import { monthDate } from "../commissions/commission-events";
import { monthsStillOpen } from "../commissions/commissions.rules";
import { fromDbDate } from "../common/dates";
import { ZERO } from "../common/money";

// ADV-01: how a paid advance reaches a payslip. PayrollService calls these inside its own transaction while it calculates,
// reviews and approves a month; paying the salary stays as it is. Nothing else writes payroll_slip_id.

type Tx = Prisma.TransactionClient;

export interface AdvanceMonth {
  branchId: string;
  /** YYYY-MM */
  month: string;
}

/** Before a month is calculated again: what its payslips held is free, then given out below. */
export async function freeAdvances(tx: Tx, periodId: string): Promise<void> {
  await tx.salaryAdvance.updateMany({
    where: { slip: { periodId } },
    data: { payrollSlipId: null },
  });
}

/** A line taken off a payslip postpones its advances: they wait for the next month's payslip. */
export async function postponeAdvances(tx: Tx, slipId: string): Promise<void> {
  await tx.salaryAdvance.updateMany({
    where: { payrollSlipId: slipId },
    data: { payrollSlipId: null },
  });
}

/**
 * The advances a payroll month takes: its own, and older ones whose own month is approved already, which are the postponed
 * ones. An older one whose month is still open stays there, because it is taken from the salary of its own month.
 */
async function takenIn(
  tx: Tx,
  { branchId, month }: AdvanceMonth,
): Promise<Prisma.SalaryAdvanceWhereInput> {
  const periods = await tx.payrollPeriod.findMany({
    where: { branchId },
    select: { year: true, month: true, status: true },
  });
  const open = monthsStillOpen(
    month,
    periods.map((one) => ({
      month: `${one.year}-${String(one.month).padStart(2, "0")}`,
      approved: one.status === "APPROVED" || one.status === "CLOSED",
    })),
  );
  return {
    branchId,
    status: "PAID",
    month: { lte: monthDate(month), notIn: open.map(monthDate) },
  };
}

async function postponedSlips(
  tx: Tx,
  slipIds: readonly string[],
): Promise<Set<string>> {
  const lines = await tx.payrollSlipLine.findMany({
    where: {
      slipId: { in: [...slipIds] },
      kind: "ADVANCE",
      auto: true,
      waived: true,
    },
    select: { slipId: true },
  });
  return new Set(lines.map((line) => line.slipId));
}

/**
 * Gives each payslip the advances of its person that no payslip holds yet, and returns how much each one takes. A payslip
 * whose line was postponed holds nothing: its amount comes back only so that the line can still say what was postponed.
 */
export async function claimAdvances(
  tx: Tx,
  payroll: AdvanceMonth & {
    slips: readonly { id: string; employeeProfileId: string }[];
  },
): Promise<Map<string, Prisma.Decimal>> {
  const amounts = new Map<string, Prisma.Decimal>();
  if (payroll.slips.length === 0) return amounts;
  // Somebody giving an advance back at the same moment waits here, or is seen as given back.
  await tx.$queryRaw`
    SELECT "id" FROM "salary_advances"
    WHERE "branch_id" = ${payroll.branchId}::uuid AND "status" = 'PAID' AND "payroll_slip_id" IS NULL
    ORDER BY "id" FOR UPDATE`;
  const slipOf = new Map(
    payroll.slips.map((slip) => [slip.employeeProfileId, slip.id]),
  );
  const [rows, postponed] = await Promise.all([
    takenIn(tx, payroll).then((where) =>
      tx.salaryAdvance.findMany({
        where: {
          ...where,
          payrollSlipId: null,
          employeeProfileId: { in: [...slipOf.keys()] },
        },
        select: { id: true, employeeProfileId: true, amount: true },
      }),
    ),
    postponedSlips(
      tx,
      payroll.slips.map((slip) => slip.id),
    ),
  ]);
  const held = new Map<string, string[]>();
  for (const row of rows) {
    const slipId = slipOf.get(row.employeeProfileId);
    if (!slipId) continue;
    amounts.set(slipId, (amounts.get(slipId) ?? ZERO).plus(row.amount));
    if (!postponed.has(slipId))
      held.set(slipId, [...(held.get(slipId) ?? []), row.id]);
  }
  for (const [slipId, ids] of held)
    await tx.salaryAdvance.updateMany({
      where: { id: { in: ids } },
      data: { payrollSlipId: slipId },
    });
  return amounts;
}

/**
 * How many advances the calculated payslips should take and do not: paid after the month was calculated, or taken by a
 * later month that was calculated first.
 */
export async function missingAdvances(
  tx: Tx,
  period: AdvanceMonth & { id: string },
): Promise<number> {
  const slips = await tx.payrollSlip.findMany({
    where: { periodId: period.id },
    select: { id: true, employeeProfileId: true },
  });
  const postponed = await postponedSlips(
    tx,
    slips.map((slip) => slip.id),
  );
  const people = slips
    .filter((slip) => !postponed.has(slip.id))
    .map((slip) => slip.employeeProfileId);
  const rows = await tx.salaryAdvance.findMany({
    where: {
      ...(await takenIn(tx, period)),
      employeeProfileId: { in: people },
    },
    select: {
      month: true,
      slip: {
        select: { periodId: true, period: { select: { status: true } } },
      },
    },
  });
  return rows.filter((row) => {
    if (!row.slip) return true;
    if (row.slip.periodId === period.id) return false;
    return (
      fromDbDate(row.month).slice(0, 7) === period.month &&
      row.slip.period.status !== "APPROVED" &&
      row.slip.period.status !== "CLOSED"
    );
  }).length;
}

/** What the payslips of a month hold, for its approval. */
export async function heldAdvances(
  tx: Tx,
  periodId: string,
): Promise<Prisma.Decimal> {
  const sum = await tx.salaryAdvance.aggregate({
    where: { slip: { periodId } },
    _sum: { amount: true },
  });
  return sum._sum.amount ?? ZERO;
}
