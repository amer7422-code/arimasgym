import type { BranchAccess } from '@prisma/client';
import type { SubscriptionState } from './state';

export interface PlanResponse {
  id: string;
  branchId: string | null;
  name: string;
  durationDays: number;
  sessions: number | null;
  price?: string;
  currency?: string;
  access: BranchAccess;
  allowedBranchIds: string[];
  maxFreezeDays: number;
  isActive: boolean;
  // F-53: list prices at branches that override the plan price (organization-wide plans only).
  branchPrices: { branchId: string; price: string; currency: string }[];
  // F-53: with ?branchId, the list price a sale there uses; null when the plan cannot be sold there.
  priceAtBranch: { branchId: string; price: string; currency: string } | null;
}

export interface SubscriptionResponse {
  id: string;
  memberId: string;
  planId: string;
  soldAtBranchId: string;
  startDate: string;
  endDate: string;
  state: SubscriptionState;
  listPrice?: string;
  price?: string;
  currency?: string;
  access: BranchAccess;
  allowedBranchIds: string[];
  remainingSessions: number | null;
  frozenDaysUsed: number;
  maxFreezeDays: number;
}

export interface SubscriptionSaleResponse extends SubscriptionResponse {
  listPrice?: string;
  price?: string;
  currency?: string;
  balance?: string;
  balanceCurrency?: string;
}

export interface SubscriptionCancelResponse extends SubscriptionResponse {
  listPrice?: string;
  price?: string;
  currency?: string;
  balance?: string;
  balanceCurrency?: string;
}


export interface SubscriptionRegisterRow {
  id: string;
  member: { id: string; memberNo: number; fullName: string };
  plan: { id: string; name: string };
  soldAtBranchId: string;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'FROZEN' | 'CANCELLED';
  state: SubscriptionState;
  price?: string;
  currency?: string;
  remainingSessions: number | null;
  frozenDaysUsed: number;
  maxFreezeDays: number;
  createdAt: string;
}

export interface SubscriptionRegisterResponse {
  items: SubscriptionRegisterRow[];
  page: number;
  pageSize: number;
  total: number;
}
