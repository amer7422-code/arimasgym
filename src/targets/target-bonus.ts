import type { Prisma } from "@prisma/client";

// TRN-TARGETS-01, SALES-TEAM-01: where the bonus of a reached target stands. Trainers and sellers read it the same way,
// since payroll pays both on the month's one automatic BONUS line.

/**
 * RUNNING: the month is not over. MISSED: it is, and the target was not reached. WAITING: reached, and on no payslip yet.
 * DRAFT: on the payslip of a month that is not approved. APPROVED: on an approved one. LEFT_OUT: taken off the payslip with
 * a reason.
 */
export type TargetBonusState =
  "RUNNING" | "MISSED" | "WAITING" | "DRAFT" | "APPROVED" | "LEFT_OUT";

/** What a target reads of the payslip that holds its bonus. */
export const BONUS_SLIP = {
  select: {
    period: { select: { status: true } },
    lines: {
      where: { kind: "BONUS", auto: true },
      select: { waived: true },
    },
  },
} satisfies Prisma.PayrollSlipDefaultArgs;
type BonusSlip = Prisma.PayrollSlipGetPayload<typeof BONUS_SLIP>;

/** Approved pay never changes again. */
export const isFinalSlip = ({ period }: BonusSlip): boolean =>
  period.status === "APPROVED" || period.status === "CLOSED";

export function bonusStateOf(
  slip: BonusSlip | undefined,
  over: boolean,
  reached: boolean,
): TargetBonusState {
  if (slip) {
    if (slip.lines.some((line) => line.waived)) return "LEFT_OUT";
    return isFinalSlip(slip) ? "APPROVED" : "DRAFT";
  }
  if (!over) return "RUNNING";
  return reached ? "WAITING" : "MISSED";
}
