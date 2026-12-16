import type { Gender, PaymentMethod } from '@prisma/client';
import type { MemberListItem } from '../members/members.response';
import type { SubscriptionSaleResponse } from '../subscriptions/subscriptions.response';
import type { EligibilityIssue } from './eligibility';

// MEM-ADD-001 responses.

export interface SubscriptionSettingsResponse {
  subscriptionOptional: boolean;
  requireIdentity: boolean;
  requireGuardianForMinors: boolean;
  ptRequiresGymMembership: boolean;
  ptMinAge: number;
  ptPlanTypeIds: string[];
  sources: string[];
  updatedAt: string;
}

export interface EnrollmentOptionsResponse {
  branchId: string;
  currency: string;
  today: string;
  settings: SubscriptionSettingsResponse;
  // What the caller may do in this branch, so the screen hides or disables the rest. The server checks again.
  capabilities: {
    canSell: boolean;
    canDiscount: boolean;
    unlimitedDiscount: boolean;
    canOverride: boolean;
    canCollect: boolean;
    canManageSettings: boolean;
  };
  // Cash needs an open drawer at the branch.
  cashSessionOpen: boolean;
  // Package type cards; id null groups plans without a type.
  packageTypes: { id: string | null; name: string; planCount: number; isPersonalTraining: boolean }[];
  plans: {
    id: string;
    name: string;
    typeId: string | null;
    durationDays: number;
    sessions: number | null;
    price: string;
    currency: string;
    maxDiscountPercent: string | null;
    eligibleGender: Gender | null;
    minAge: number | null;
    maxAge: number | null;
  }[];
  sellers: { id: string; name: string }[];
  // Trainers at the branch, fewest active members first; the first one is the suggestion.
  trainers: { id: string; name: string; activeMembers: number }[];
  suggestedTrainerId: string | null;
  currentUserId: string;
}

export interface EnrollmentQuoteResponse {
  planId: string;
  currency: string;
  listPrice: string;
  discountPercent: string;
  discountAmount: string;
  finalPrice: string;
  startDate: string;
  endDate: string;
  maxDiscountPercent: string | null;
  // False when the caller may not give this discount.
  discountAllowed: boolean;
  discountAboveCap: boolean;
  issues: EligibilityIssue[];
}

export interface EnrollmentResponse {
  member: MemberListItem;
  subscription: SubscriptionSaleResponse | null;
  payments: { id: string; receiptNo: string; amount: string; method: PaymentMethod; currency: string }[];
  balance: string;
  balanceCurrency: string;
  // Rules passed by override (recorded in the audit log with the reason).
  overridden: string[];
}

export interface EnrollmentDraftSummary {
  id: string;
  title: string;
  updatedAt: string;
  expiresAt: string;
  createdBy: { id: string; name: string };
}

export interface EnrollmentDraftDetail {
  id: string;
  branchId: string;
  title: string;
  data: Record<string, unknown>;
  updatedAt: string;
  expiresAt: string;
}
