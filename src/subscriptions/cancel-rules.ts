import { Prisma } from '@prisma/client';
import { daysBetween, fromDbDate, todayIn } from '../common/dates';
import type { PrismaService } from '../prisma/prisma.service';
import { changeCredit } from './credit';
import type { CancelRuleBreak } from './subscriptions.response';

// SUB-CANCEL-01: Subscription settings → 5. Refunds and cancellations (owner approved on 2026-12-23). The release
// defaults keep cancelling as it was before this section: the whole price is credited back, there is no fee, no time
// limit and no visit rule, and a reason is required. subscription.cancel.override passes the time-window and
// after-visit rules with a written reason.

type Db = Prisma.TransactionClient | PrismaService;
const ZERO = new Prisma.Decimal(0);

export type CancelCreditMode = 'FULL' | 'UNUSED' | 'NONE';
export type CancelReasonMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';

export async function readCancelSettings(db: Db) {
  const s = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      cancelCreditMode: true, cancelFeeType: true, cancelFeeValue: true, cancelWindowEnabled: true, cancelWindowDays: true,
      cancelBlockAfterVisit: true, cancelRefundNow: true, cancelReasonMode: true, cancelReasons: true,
      cancelApprovalRequired: true, cancelApprovalFirstStep: true,
    },
  });
  const mode = s?.cancelReasonMode;
  return {
    creditMode: (s?.cancelCreditMode === 'UNUSED' || s?.cancelCreditMode === 'NONE' ? s.cancelCreditMode : 'FULL') as CancelCreditMode,
    feeType: (s?.cancelFeeType === 'PERCENT' ? 'PERCENT' : 'FIXED') as 'FIXED' | 'PERCENT',
    feeValue: s?.cancelFeeValue ?? ZERO,
    windowEnabled: s?.cancelWindowEnabled ?? false,
    windowDays: s?.cancelWindowDays ?? 14,
    blockAfterVisit: s?.cancelBlockAfterVisit ?? false,
    refundNow: s?.cancelRefundNow ?? false,
    reasonMode: (mode === 'HIDDEN' || mode === 'OPTIONAL' ? mode : 'REQUIRED') as CancelReasonMode,
    reasons: s?.cancelReasons ?? [],
    // SUB-CANCEL-02
    approvalRequired: s?.cancelApprovalRequired ?? false,
    approvalFirstStep: s?.cancelApprovalFirstStep ?? false,
  };
}

export type CancelRules = Awaited<ReturnType<typeof readCancelSettings>>;

// The cancellation fee: the fixed amount, or the percent of the subscription price, rounded to cents.
export function cancelFee(input: { feeType: 'FIXED' | 'PERCENT'; feeValue: Prisma.Decimal; price: Prisma.Decimal }): Prisma.Decimal {
  if (input.feeValue.lessThanOrEqualTo(0)) return ZERO;
  if (input.feeType === 'FIXED') return input.feeValue;
  return input.price.times(input.feeValue).dividedBy(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

// The amount a cancel credits back: the whole price, the unused part (days left, or the smaller share of entry
// sessions left), or nothing.
export function cancelCredit(input: {
  mode: CancelCreditMode;
  price: Prisma.Decimal;
  totalDays: number;
  remainingDays: number;
  totalSessions: number | null;
  remainingSessions: number | null;
}): Prisma.Decimal {
  if (input.mode === 'NONE' || input.price.lessThanOrEqualTo(0)) return ZERO;
  if (input.mode === 'FULL') return input.price;
  return changeCredit({
    base: input.price, totalDays: input.totalDays, remainingDays: input.remainingDays,
    totalSessions: input.totalSessions, remainingSessions: input.remainingSessions,
  });
}

// Everything a cancel would do to this subscription, with nothing written.
export async function assessCancel(
  db: Db,
  sub: {
    id: string; price: Prisma.Decimal; startDate: Date; endDate: Date; createdAt: Date; remainingSessions: number | null; plan: { sessions: number | null };
    awaitingFirstVisit?: boolean; runDays?: number | null;
  },
  tz: string,
  rules: CancelRules,
) {
  const today = todayIn(tz);
  const start = fromDbDate(sub.startDate);
  const end = fromDbDate(sub.endDate);
  const from = start > today ? start : today;
  // SUB-START-01: a subscription waiting for the first attendance has not started, so every day it would run is left.
  const waiting = sub.awaitingFirstVisit && sub.runDays ? sub.runDays : null;
  const totalDays = waiting ?? Math.max(1, daysBetween(start, end) + 1);
  const remainingDays = waiting ?? Math.max(0, daysBetween(from, end) + 1);
  const credit = cancelCredit({
    mode: rules.creditMode, price: sub.price, totalDays, remainingDays,
    totalSessions: sub.plan.sessions, remainingSessions: sub.remainingSessions,
  });
  const fee = cancelFee({ feeType: rules.feeType, feeValue: rules.feeValue, price: sub.price });

  const breaks: CancelRuleBreak[] = [];
  if (rules.windowEnabled) {
    const since = daysBetween(todayIn(tz, sub.createdAt), today);
    if (since > rules.windowDays) {
      breaks.push({ rule: 'window', message: `${since} days have passed since payment; a cancel is allowed within ${rules.windowDays}` });
    }
  }
  if (rules.blockAfterVisit) {
    const visits = await db.accessDecision.count({ where: { subscriptionId: sub.id, result: 'ALLOWED' } });
    if (visits > 0) breaks.push({ rule: 'visit', message: `The member has visited ${visits} times on this subscription` });
  }
  return { credit, fee, remainingDays, breaks };
}
