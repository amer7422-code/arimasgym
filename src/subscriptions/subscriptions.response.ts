import type { BranchAccess } from '@prisma/client';
import type { SubscriptionState } from './state';

export interface PlanResponse {
  id: string;
  branchId: string | null;
  typeId: string | null;
  typeName: string | null;
  archivedAt: string | null;
  showInApp: boolean;
  name: string;
  durationDays: number;
  sessions: number | null;
  price: string;
  currency: string;
  access: BranchAccess;
  allowedBranchIds: string[];
  maxFreezeDays: number;
  // MEM-ADD-001: largest discount in percent, e.g. "20.00"; null = no cap.
  maxDiscountPercent: string | null;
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
  listPrice: string;
  price: string;
  currency: string;
  access: BranchAccess;
  allowedBranchIds: string[];
  remainingSessions: number | null;
  frozenDaysUsed: number;
  maxFreezeDays: number;
  // MEM-ADD-001.
  sellerId: string | null;
  preferredTime: string | null;
  trainerNote: string | null;
  trainerId: string | null;
  source: string | null;
}

export interface SubscriptionSaleResponse extends SubscriptionResponse {
  balance: string;
  balanceCurrency: string;
}

export interface SubscriptionCancelResponse extends SubscriptionResponse {
  balance: string;
  balanceCurrency: string;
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
