import type { BranchAccess } from '@prisma/client';
import type { SubscriptionState } from './state';

export interface PlanResponse {
  id: string;
  branchId: string | null;
  name: string;
  durationDays: number;
  sessions: number | null;
  price: string;
  currency: string;
  access: BranchAccess;
  allowedBranchIds: string[];
  maxFreezeDays: number;
  isActive: boolean;
}

export interface SubscriptionResponse {
  id: string;
  memberId: string;
  planId: string;
  soldAtBranchId: string;
  startDate: string;
  endDate: string;
  state: SubscriptionState;
  listPrice: string;
  price: string;
  currency: string;
  access: BranchAccess;
  allowedBranchIds: string[];
  remainingSessions: number | null;
  frozenDaysUsed: number;
  maxFreezeDays: number;
}

export interface SubscriptionSaleResponse extends SubscriptionResponse {
  balance: string;
  balanceCurrency: string;
}

export interface SubscriptionCancelResponse extends SubscriptionResponse {
  balance: string;
  balanceCurrency: string;
}
