import type { BranchAccess, SubscriptionStatus } from '@prisma/client';
import { fromDbDate } from '../common/dates';

export type SubscriptionState = 'UPCOMING' | 'ACTIVE' | 'FROZEN' | 'SUSPENDED' | 'EXPIRED' | 'CANCELLED';

export interface SubscriptionLike {
  status: SubscriptionStatus;
  startDate: Date;
  endDate: Date;
}

// EXPIRED is derived from the date rather than stored, so there is no nightly
// job that can fail or run late.
export function subscriptionState(sub: SubscriptionLike, today: string): SubscriptionState {
  if (sub.status === 'CANCELLED') return 'CANCELLED';
  if (fromDbDate(sub.endDate) < today) return 'EXPIRED';
  if (sub.status === 'FROZEN') return 'FROZEN';
  // MEM-ADD-003: a suspended subscription gives no entry (entitlements treat it as not valid).
  if (sub.status === 'SUSPENDED') return 'SUSPENDED';
  if (fromDbDate(sub.startDate) > today) return 'UPCOMING';
  return 'ACTIVE';
}

export function allowsBranch(sub: { access: BranchAccess; allowedBranchIds: string[] }, branchId: string): boolean {
  return sub.access === 'ALL_BRANCHES' || sub.allowedBranchIds.includes(branchId);
}
