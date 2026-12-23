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
  trainerSessions: number | null;
  trainerSessionDeductionMode: 'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY';
  attendanceDays: number[];
  attendanceDaysEnabled: boolean;
  attendanceDaysEnforced: boolean;
  attendanceTimesEnabled: boolean;
  attendanceTimesEnforced: boolean;
  accessWindows: unknown;
  price: string;
  currency: string;
  access: BranchAccess;
  allowedBranchIds: string[];
  maxFreezeDays: number;
  // MEM-ADD-001: largest discount in percent, e.g. "20.00"; null = no cap.
  maxDiscountPercent: string | null;
  // MEM-ADD-004.
  guardianRequired: boolean;
  // REF-001: friends a member of this package may invite during one subscription.
  guestPasses: number;
  isActive: boolean;
  // F-53: list prices at branches that override the plan price (organization-wide plans only).
  branchPrices: { branchId: string; price: string; currency: string }[];
  // F-53: with ?branchId, the list price a sale there uses; null when the plan cannot be sold there.
  priceAtBranch: { branchId: string; price: string; currency: string } | null;
  // SRV-01: services the package includes for free, copied onto each subscription sold.
  includedServices: { serviceId: string; name: string; quantity: number }[];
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
  remainingTrainerSessions: number | null;
  trainerSessionDeductionMode: 'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY';
  attendanceDays: number[];
  attendanceDaysEnabled: boolean;
  attendanceDaysEnforced: boolean;
  attendanceTimesEnabled: boolean;
  attendanceTimesEnforced: boolean;
  accessWindows: unknown;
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

// SUB-FREEZE-01: the freeze rules the freeze form needs, for staff who may freeze (they may not open Settings).
export interface FreezeRulesResponse {
  reasonMode: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  reasons: string[];
  backdateReasonRequired: boolean;
  backdateMaxDays: number;
  minDaysEnabled: boolean;
  minDays: number;
  maxCount: number;
  blockLastDays: number;
}

// SUB-TRANSFER-01: the transfer rules from the subscription settings, for the transfer form.
export interface TransferRulesResponse {
  enabled: boolean;
  otherBranch: boolean;
  minRemainingDays: number;
  blockDebt: boolean;
  noRetransfer: boolean;
  queueAfterActive: boolean;
  reasonMode: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  reasons: string[];
  feeType: 'FIXED' | 'PERCENT';
  /** An amount for FIXED, a percent of the subscription's price for PERCENT. */
  feeValue: string;
  feeLocked: boolean;
  feePayer: 'RECEIVER' | 'GIVER';
  /** SUB-TRANSFER-02: a transfer needs approval; staff without subscription.transfer.approve send a request. */
  approvalRequired: boolean;
  /** A first approval (subscription.transfer.approve_first) comes before the final one. */
  approvalFirstStep: boolean;
}

export interface TransferMemberRef {
  id: string;
  memberNo: number;
  fullName: string;
}

export interface SubscriptionTransferResponse {
  transferId: string;
  fromSubscriptionId: string;
  toSubscriptionId: string;
  fromMember: TransferMemberRef;
  toMember: TransferMemberRef;
  startDate: string;
  endDate: string;
  remainingDays: number;
  fee: string;
  currency: string;
  /** Null when there was no fee. */
  feePayerMemberId: string | null;
  overriddenRules: string[];
}

export type TransferRequestStatus = 'PENDING_FIRST' | 'PENDING_FINAL' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

// SUB-TRANSFER-02: a transfer asked for while the settings require approval.
export interface TransferRequestResponse {
  id: string;
  status: TransferRequestStatus;
  subscriptionId: string;
  fromMember: TransferMemberRef;
  toMember: TransferMemberRef;
  reason: string | null;
  /** The fee asked for; null takes the settings' default when the transfer happens. */
  fee: string | null;
  overriddenRules: string[];
  requestedById: string;
  requestedAt: string;
  firstApprovedById: string | null;
  firstApprovedAt: string | null;
  decidedById: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** The transfer the final approval made. */
  transfer: SubscriptionTransferResponse | null;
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
  status: 'ACTIVE' | 'FROZEN' | 'CANCELLED' | 'SUSPENDED';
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

// MEM-ADD-003: subscriptions ending soon or ended lately.
export interface ExpiringSubscriptionRow {
  subscriptionId: string;
  member: { id: string; memberNo: number; fullName: string; phone: string | null };
  plan: { id: string; name: string };
  startDate: string;
  endDate: string;
  // Days from today to the end date; negative once it ended.
  daysLeft: number;
  state: SubscriptionState;
  remainingSessions: number | null;
  sellerId: string | null;
  trainerId: string | null;
  // The member already holds a later subscription.
  renewed: boolean;
}

export interface ExpiringSubscriptionsResponse {
  items: ExpiringSubscriptionRow[];
  page: number;
  pageSize: number;
  total: number;
  withinDays: number;
  expiredDays: number;
  // More subscriptions matched than one request reads; narrow the window.
  truncated: boolean;
}
