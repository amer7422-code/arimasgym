import { Prisma } from "@prisma/client";
import { monthDate } from "../commissions/commission-events";
import { monthsStillOpen } from "../commissions/commissions.rules";
import { fromDbDate } from "../common/dates";
import { ZERO } from "../common/money";
import { shiftMonth } from "../targets/targets.rules";
import { payExtraRules } from "./overtime-days";
import { coversMonth, hourRate, overtimeAmount } from "./pay-extras.rules";

// PAY-EXTRAS-01: how the fixed allowances and the approved overtime reach a payslip. PayrollService calls these inside its
// own transaction while it calculates, reviews and approves a month; the ledger entry and the payment stay as they are.
// Nothing else writes payroll_slip_id or the amount of an overtime approval.

type Tx = Prisma.TransactionClient;

interface PayrollMonth {
  branchId: string;
  /** YYYY-MM */
  month: string;
  currency: string;
}

// ---------- Allowances ----------

export interface MonthAllowance {
  id: string;
  employeeProfileId: string;
  name: string;
  amount: Prisma.Decimal;
}

/** The approved allowances of a month in the currency of the payroll; none while the branch has them switched off. */
export async function monthAllowances(
  tx: Tx,
  payroll: PayrollMonth & { employeeProfileIds: readonly string[] },
): Promise<MonthAllowance[]> {
  if (payroll.employeeProfileIds.length === 0) return [];
  if (!(await payExtraRules(tx, payroll.branchId)).allowancesEnabled) return [];
  const rows = await tx.employeeAllowance.findMany({
    where: {
      employeeProfileId: { in: [...payroll.employeeProfileIds] },
      status: "APPROVED",
      currency: payroll.currency,
      startsMonth: { lte: monthDate(payroll.month) },
    },
    select: {
      id: true,
      employeeProfileId: true,
      name: true,
      amount: true,
      startsMonth: true,
      endsMonth: true,
    },
    orderBy: [{ startsMonth: "asc" }, { id: "asc" }],
  });
  return rows.filter((row) =>
    coversMonth(
      {
        startsMonth: fromDbDate(row.startsMonth).slice(0, 7),
        endsMonth: row.endsMonth && fromDbDate(row.endsMonth).slice(0, 7),
      },
      payroll.month,
    ),
  );
}

/** One automatic line for each allowance, in its own name. A line taken off once stays off. */
export async function setAllowanceLines(
  tx: Tx,
  slipId: string,
  allowances: readonly { id: string; name: string; amount: Prisma.Decimal }[],
  userId: string,
): Promise<void> {
  const current = await tx.payrollSlipLine.findMany({
    where: { slipId, allowanceId: { not: null } },
    select: { id: true, allowanceId: true },
  });
  const gone = current.filter(
    (line) => !allowances.some((one) => one.id === line.allowanceId),
  );
  if (gone.length > 0)
    await tx.payrollSlipLine.deleteMany({
      where: { id: { in: gone.map((line) => line.id) } },
    });
  for (const one of allowances) {
    const line = current.find((item) => item.allowanceId === one.id);
    if (line)
      await tx.payrollSlipLine.update({
        where: { id: line.id },
        data: { amount: one.amount, label: one.name },
      });
    else
      await tx.payrollSlipLine.create({
        data: {
          slipId,
          kind: "ALLOWANCE",
          auto: true,
          label: one.name,
          amount: one.amount,
          allowanceId: one.id,
          createdById: userId,
        },
      });
  }
}

/** Whether an allowance was approved, stopped or switched since the month was calculated. */
export async function allowancesChanged(
  tx: Tx,
  period: PayrollMonth & { id: string },
): Promise<boolean> {
  const slips = await tx.payrollSlip.findMany({
    where: { periodId: period.id },
    select: {
      id: true,
      employeeProfileId: true,
      lines: {
        where: { allowanceId: { not: null } },
        select: { allowanceId: true },
      },
    },
  });
  const allowances = await monthAllowances(tx, {
    ...period,
    employeeProfileIds: slips.map((slip) => slip.employeeProfileId),
  });
  const key = (employeeProfileId: string, id: string | null) =>
    `${employeeProfileId}:${id}`;
  const expected = new Set(
    allowances.map((one) => key(one.employeeProfileId, one.id)),
  );
  const found = slips.flatMap((slip) =>
    slip.lines.map((line) => key(slip.employeeProfileId, line.allowanceId)),
  );
  return (
    found.length !== expected.size || found.some((one) => !expected.has(one))
  );
}

// ---------- Overtime ----------

/** Before a month is calculated again: what its payslips held is free, then given out below. */
export async function freeOvertime(tx: Tx, periodId: string): Promise<void> {
  await tx.overtimeApproval.updateMany({
    where: { slip: { periodId } },
    data: { payrollSlipId: null, amount: null },
  });
}

/**
 * The approved overtime a payroll month pays: its own, and older overtime whose own month is approved already or never was
 * calculated, which is what was approved late. An older one whose month is still open is paid there.
 */
async function takenIn(
  tx: Tx,
  payroll: Pick<PayrollMonth, "branchId" | "month">,
): Promise<Prisma.OvertimeApprovalWhereInput> {
  const periods = await tx.payrollPeriod.findMany({
    where: { branchId: payroll.branchId },
    select: { year: true, month: true, status: true },
  });
  const open = monthsStillOpen(
    payroll.month,
    periods.map((one) => ({
      month: `${one.year}-${String(one.month).padStart(2, "0")}`,
      approved: one.status === "APPROVED" || one.status === "CLOSED",
    })),
  );
  const within = (month: string) => ({
    gte: monthDate(month),
    lt: monthDate(shiftMonth(month, 1)),
  });
  return {
    status: "APPROVED",
    workDate: { lt: monthDate(shiftMonth(payroll.month, 1)) },
    ...(open.length > 0
      ? { NOT: { OR: open.map((month) => ({ workDate: within(month) })) } }
      : {}),
  };
}

/**
 * Gives each payslip the approved overtime of its person that no payslip holds yet, whichever branch they worked it at, and
 * returns what each one is paid for it. The pay of an hour comes from the month that pays; what it adds by day and by night
 * is the one of the day it was approved.
 */
export async function claimOvertime(
  tx: Tx,
  payroll: PayrollMonth & {
    dayDivisor: number;
    slips: readonly {
      id: string;
      employeeProfileId: string;
      monthlySalary: Prisma.Decimal;
      /** All the allowances of a whole month. */
      allowances: Prisma.Decimal;
    }[];
  },
): Promise<Map<string, Prisma.Decimal>> {
  const paid = new Map<string, Prisma.Decimal>();
  if (payroll.slips.length === 0) return paid;
  const rows = await tx.overtimeApproval.findMany({
    where: {
      ...(await takenIn(tx, payroll)),
      payrollSlipId: null,
      employeeProfileId: {
        in: payroll.slips.map((slip) => slip.employeeProfileId),
      },
    },
  });
  for (const row of rows) {
    const slip = payroll.slips.find(
      (one) => one.employeeProfileId === row.employeeProfileId,
    );
    if (!slip) continue;
    const amount = overtimeAmount(
      { day: row.dayMinutes, night: row.nightMinutes },
      hourRate(
        row.withAllowances
          ? slip.monthlySalary.plus(slip.allowances)
          : slip.monthlySalary,
        payroll.dayDivisor,
        row.hoursPerDay,
      ),
      row,
    );
    // Somebody taking a decision back at the same moment leaves nothing to pay.
    const held = await tx.overtimeApproval.updateMany({
      where: { id: row.id, payrollSlipId: null },
      data: { payrollSlipId: slip.id, amount },
    });
    if (held.count === 1)
      paid.set(slip.id, (paid.get(slip.id) ?? ZERO).plus(amount));
  }
  return paid;
}

/**
 * Whether overtime was approved or taken back since the month was calculated, or is held by a later month that was
 * calculated first.
 */
export async function overtimeChanged(
  tx: Tx,
  period: PayrollMonth & { id: string },
): Promise<boolean> {
  const slips = await tx.payrollSlip.findMany({
    where: { periodId: period.id },
    select: {
      employeeProfileId: true,
      overtime: { select: { amount: true } },
      lines: {
        where: { kind: "OVERTIME", auto: true },
        select: { amount: true },
      },
    },
  });
  const sum = (amounts: readonly { amount: Prisma.Decimal | null }[]) =>
    amounts.reduce((total, one) => total.plus(one.amount ?? ZERO), ZERO);
  if (slips.some((slip) => !sum(slip.overtime).equals(sum(slip.lines))))
    return true;
  const rows = await tx.overtimeApproval.findMany({
    where: {
      ...(await takenIn(tx, period)),
      employeeProfileId: { in: slips.map((slip) => slip.employeeProfileId) },
    },
    select: {
      workDate: true,
      slip: {
        select: { periodId: true, period: { select: { status: true } } },
      },
    },
  });
  return rows.some((row) => {
    if (!row.slip) return true;
    if (row.slip.periodId === period.id) return false;
    return (
      fromDbDate(row.workDate).slice(0, 7) === period.month &&
      row.slip.period.status !== "APPROVED" &&
      row.slip.period.status !== "CLOSED"
    );
  });
}
