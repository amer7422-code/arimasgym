import { Prisma } from '@prisma/client';

const ZERO = new Prisma.Decimal(0);

// SUB-CHANGE-01 / SUB-CANCEL-01: the credit for the unused part of a subscription: the base amount times the share of
// days left, or of entry sessions left when the package counts sessions and fewer of them are left. Pure, so the
// arithmetic is tested without the database, and shared by package changes and cancellations.
export function changeCredit(input: {
  base: Prisma.Decimal;
  totalDays: number;
  remainingDays: number;
  totalSessions: number | null;
  remainingSessions: number | null;
}): Prisma.Decimal {
  if (input.base.lessThanOrEqualTo(0) || input.totalDays <= 0 || input.remainingDays <= 0) return ZERO;
  let share = new Prisma.Decimal(Math.min(input.remainingDays, input.totalDays)).dividedBy(input.totalDays);
  if (input.totalSessions !== null && input.totalSessions > 0 && input.remainingSessions !== null) {
    const sessions = new Prisma.Decimal(Math.max(0, Math.min(input.remainingSessions, input.totalSessions))).dividedBy(input.totalSessions);
    if (sessions.lessThan(share)) share = sessions;
  }
  return input.base.times(share).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
}
