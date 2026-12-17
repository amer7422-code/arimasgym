import type { BranchAccess, SubscriptionStatus } from '@prisma/client';
import { allowsBranch, subscriptionState } from '../subscriptions/state';

// One place that answers "may this member do this, and on which subscription?"
// (BLUEPRINT-v1 §6, P0-5). Today it knows one action, entering a branch, and it reads the
// terms copied onto the subscription at sale time. Booking a class, a PT session or a
// service will be added here as new actions, so the door, the booking screen and the
// devices cannot reach different answers.
//
// Member-level rules (member active, repeat scan, outstanding balance) are door policy
// and stay in attendance/decide.ts. This function only judges the subscriptions.

export type EntitlementAction = 'ENTER_BRANCH';

export interface EntitlementContext {
  today: string; // YYYY-MM-DD in the branch time zone
  branchId: string;
}

// The purchased snapshot of one subscription.
export interface SubscriptionTerms {
  id: string;
  status: SubscriptionStatus;
  startDate: Date;
  endDate: Date;
  access: BranchAccess;
  allowedBranchIds: string[];
  remainingSessions: number | null; // null = unlimited visits within the dates
}

export type EntitlementDenial = 'NO_VALID_SUBSCRIPTION' | 'SUBSCRIPTION_FROZEN' | 'BRANCH_NOT_ALLOWED' | 'NO_SESSIONS_LEFT';

export type EntitlementResult =
  | { granted: true; subscriptionId: string; consumesSession: boolean }
  | { granted: false; reason: EntitlementDenial; subscriptionId?: string };

// Checks in this order: valid today -> not frozen -> covers the branch -> has sessions left.
// The first failing check gives the reason. When several subscriptions qualify, the one
// ending soonest is used, so the member spends the entitlement that expires first.
export function evaluateEntitlement(subscriptions: SubscriptionTerms[], action: EntitlementAction, context: EntitlementContext): EntitlementResult {
  switch (action) {
    case 'ENTER_BRANCH':
      return enterBranch(subscriptions, context);
  }
}

function enterBranch(subscriptions: SubscriptionTerms[], { today, branchId }: EntitlementContext): EntitlementResult {
  const inDates = subscriptions.filter((s) => {
    const state = subscriptionState(s, today);
    return state === 'ACTIVE' || state === 'FROZEN';
  });
  if (inDates.length === 0) return { granted: false, reason: 'NO_VALID_SUBSCRIPTION' };

  const unfrozen = inDates.filter((s) => s.status !== 'FROZEN');
  if (unfrozen.length === 0) return { granted: false, reason: 'SUBSCRIPTION_FROZEN', subscriptionId: inDates[0].id };

  const here = unfrozen.filter((s) => allowsBranch(s, branchId));
  if (here.length === 0) return { granted: false, reason: 'BRANCH_NOT_ALLOWED', subscriptionId: unfrozen[0].id };

  const usable = here
    .filter((s) => s.remainingSessions === null || s.remainingSessions > 0)
    .sort((a, b) => a.endDate.getTime() - b.endDate.getTime());
  if (usable.length === 0) return { granted: false, reason: 'NO_SESSIONS_LEFT', subscriptionId: here[0].id };

  const chosen = usable[0];
  return { granted: true, subscriptionId: chosen.id, consumesSession: chosen.remainingSessions !== null };
}

// SRV-01 (PKG-02 D8 and D13): may this subscription's included service be used here today? The subscription is
// fixed (the balance lives on it), so this judges one subscription, in the same order as entering: valid today ->
// not frozen -> covers the branch -> entry sessions left. Entry windows, the member's outstanding balance and branch
// hours do not block (D13). A use never consumes an entry session.
export function evaluateServiceUse(sub: SubscriptionTerms, { today, branchId }: EntitlementContext): { granted: true } | { granted: false; reason: EntitlementDenial } {
  const state = subscriptionState(sub, today);
  if (state === 'FROZEN') return { granted: false, reason: 'SUBSCRIPTION_FROZEN' };
  if (state !== 'ACTIVE') return { granted: false, reason: 'NO_VALID_SUBSCRIPTION' };
  if (!allowsBranch(sub, branchId)) return { granted: false, reason: 'BRANCH_NOT_ALLOWED' };
  if (sub.remainingSessions !== null && sub.remainingSessions <= 0) return { granted: false, reason: 'NO_SESSIONS_LEFT' };
  return { granted: true };
}
