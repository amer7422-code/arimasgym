import type { AccessReason, MemberStatus } from '@prisma/client';
import { evaluateEntitlement, type SubscriptionTerms } from '../entitlements/evaluate';

export interface DecisionInput {
  branchId: string;
  today: string;
  weekday?: number;
  minute?: number;
  member: { status: MemberStatus } | null;
  balanceOwed: boolean; // receivable balance > 0
  instalmentLate?: boolean; // SUB-INST-02: an instalment late past the entry stop's days
  allowedRecently: boolean; // an ALLOWED decision at this branch in the last few minutes
  subscriptions: SubscriptionTerms[];
}

export type Decision =
  | { result: 'ALLOWED'; reason: 'OK'; subscriptionId: string; consumesSession: boolean }
  | { result: 'ALLOWED'; reason: 'DUPLICATE_RECENT' }
  | { result: 'DENIED'; reason: AccessReason; subscriptionId?: string };

// Pure rule set for the door, in this order:
// member exists and is active -> repeat scan -> outstanding balance (F-37) -> a late instalment (SUB-INST-02)
// -> the subscriptions, judged by evaluateEntitlement (valid today, not frozen,
//    covers this branch, allowed day and time, attendance days left, sessions left; the one ending soonest is used).
export function decideAccess(input: DecisionInput): Decision {
  if (!input.member) return { result: 'DENIED', reason: 'MEMBER_NOT_FOUND' };
  if (input.member.status !== 'ACTIVE') return { result: 'DENIED', reason: 'MEMBER_INACTIVE' };
  if (input.allowedRecently) return { result: 'ALLOWED', reason: 'DUPLICATE_RECENT' };
  if (input.balanceOwed) return { result: 'DENIED', reason: 'OUTSTANDING_BALANCE' };
  if (input.instalmentLate) return { result: 'DENIED', reason: 'INSTALMENT_OVERDUE' };

  const e = evaluateEntitlement(input.subscriptions, 'ENTER_BRANCH', { today: input.today, branchId: input.branchId, weekday: input.weekday, minute: input.minute });
  if (e.granted) return { result: 'ALLOWED', reason: 'OK', subscriptionId: e.subscriptionId, consumesSession: e.consumesSession };
  return e.subscriptionId === undefined ? { result: 'DENIED', reason: e.reason } : { result: 'DENIED', reason: e.reason, subscriptionId: e.subscriptionId };
}
