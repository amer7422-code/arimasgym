import type { AccessReason, BranchAccess, MemberStatus, SubscriptionStatus } from '@prisma/client';
import { allowsBranch, subscriptionState } from '../subscriptions/state';

export interface DecisionInput {
  branchId: string;
  today: string;
  member: { status: MemberStatus } | null;
  balanceOwed: boolean; // receivable balance > 0
  allowedRecently: boolean; // an ALLOWED decision at this branch in the last few minutes
  subscriptions: {
    id: string;
    status: SubscriptionStatus;
    startDate: Date;
    endDate: Date;
    access: BranchAccess;
    allowedBranchIds: string[];
    remainingSessions: number | null;
  }[];
}

export type Decision =
  | { result: 'ALLOWED'; reason: 'OK'; subscriptionId: string; consumesSession: boolean }
  | { result: 'ALLOWED'; reason: 'DUPLICATE_RECENT' }
  | { result: 'DENIED'; reason: AccessReason; subscriptionId?: string };

// Pure rule set for the door, in this order:
// member exists and is active -> repeat scan -> outstanding balance (F-37)
// -> a subscription valid today -> not frozen -> covers this branch -> has sessions left.
// When several subscriptions qualify, the one ending soonest is used.
export function decideAccess(input: DecisionInput): Decision {
  if (!input.member) return { result: 'DENIED', reason: 'MEMBER_NOT_FOUND' };
  if (input.member.status !== 'ACTIVE') return { result: 'DENIED', reason: 'MEMBER_INACTIVE' };
  if (input.allowedRecently) return { result: 'ALLOWED', reason: 'DUPLICATE_RECENT' };
  if (input.balanceOwed) return { result: 'DENIED', reason: 'OUTSTANDING_BALANCE' };

  const inDates = input.subscriptions.filter((s) => {
    const state = subscriptionState(s, input.today);
    return state === 'ACTIVE' || state === 'FROZEN';
  });
  if (inDates.length === 0) return { result: 'DENIED', reason: 'NO_VALID_SUBSCRIPTION' };

  const unfrozen = inDates.filter((s) => s.status !== 'FROZEN');
  if (unfrozen.length === 0) return { result: 'DENIED', reason: 'SUBSCRIPTION_FROZEN', subscriptionId: inDates[0].id };

  const here = unfrozen.filter((s) => allowsBranch(s, input.branchId));
  if (here.length === 0) return { result: 'DENIED', reason: 'BRANCH_NOT_ALLOWED', subscriptionId: unfrozen[0].id };

  const usable = here
    .filter((s) => s.remainingSessions === null || s.remainingSessions > 0)
    .sort((a, b) => a.endDate.getTime() - b.endDate.getTime());
  if (usable.length === 0) return { result: 'DENIED', reason: 'NO_SESSIONS_LEFT', subscriptionId: here[0].id };

  const chosen = usable[0];
  return { result: 'ALLOWED', reason: 'OK', subscriptionId: chosen.id, consumesSession: chosen.remainingSessions !== null };
}
