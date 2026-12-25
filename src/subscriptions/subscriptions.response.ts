import type { BranchAccess } from '@prisma/client';
import type { VisitDaysPeriod } from '../entitlements/visit-days';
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
  // PKG-DAYS-01: attendance days allowed per week, per month or over the subscription; both null = no limit.
  visitDaysLimit: number | null;
  visitDaysPeriod: VisitDaysPeriod | null;
  price: string;
  currency: string;
  access: BranchAccess;
  allowedBranchIds: string[];
  maxFreezeDays: number;
  // MEM-ADD-001: largest discount in percent, e.g. "20.00"; null = no cap.
  maxDiscountPercent: string | null;
  // SUB-CHANGE-01: this package's own days for an upgrade or a downgrade after payment; null = the settings' days.
  changeUpgradeDays: number | null;
  changeDowngradeDays: number | null;
  // MEM-ADD-004.
  guardianRequired: boolean;
  // REF-001: friends a member of this package may invite during one subscription.
  guestPasses: number;
  // SUB-POINTS-01: points a paid sale of the package earns.
  points: number;
  // SUB-RENEW-01: the price for a returning customer, in the package's currency; null = none.
  returningPrice: string | null;
  // SUB-START-01: INHERIT follows the settings' first-attendance default, ON always starts on it, OFF never does.
  firstVisitPolicy: 'INHERIT' | 'ON' | 'OFF';
  // SUB-INST-01: the package's own minimum first payment for an instalment sale; null = the settings' minimum.
  instalmentMinFirstType: 'FIXED' | 'PERCENT' | null;
  instalmentMinFirstValue: string | null;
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
  // PKG-DAYS-01: the package's attendance-day limit as it was when sold.
  visitDaysLimit: number | null;
  visitDaysPeriod: VisitDaysPeriod | null;
  frozenDaysUsed: number;
  maxFreezeDays: number;
  // MEM-ADD-001.
  sellerId: string | null;
  preferredTime: string | null;
  trainerNote: string | null;
  trainerId: string | null;
  source: string | null;
  // SUB-RENEW-01: the sale renewed a subscription of the same package type, and it was sold to a returning customer.
  isRenewal: boolean;
  isReturning: boolean;
  // SUB-START-01: the subscription waits for the member's first attendance from its planned start until
  // firstVisitBy, the last day it still counts; after that it starts by firstVisitLapse. firstVisitAt is when the
  // first attendance started it.
  awaitingFirstVisit: boolean;
  plannedStartDate: string | null;
  firstVisitBy: string | null;
  firstVisitLapse: 'KEEP_ORIGINAL' | 'START_LAST_DAY' | null;
  firstVisitAt: string | null;
}

// SUB-RENEW-01: what selling this package to this member would be.
export interface SaleQuoteResponse {
  // The sale will be marked as a renewal (renewal tagging is on and the member had this package type).
  renewal: boolean;
  // The member counts as a returning customer.
  returning: boolean;
  // Days since the member's last subscription ended; null when they never had one or one still runs.
  daysSinceLastEnd: number | null;
  // The settings' days for a returning customer; 0 = off.
  returningDays: number;
  // The list price at this branch and the returning price staff may sell at without discount.apply.
  listPrice: string | null;
  returningPrice: string | null;
  currency: string | null;
  // SUB-INST-01: selling on instalments, while the settings turn it on; null when they are off.
  instalments: SaleInstalmentOffer | null;
  // SUB-START-01: the start limits and the first-attendance start.
  start: SaleStartOffer;
}

// SUB-START-01: how a sale may start.
export interface SaleStartOffer {
  // The settings start sales on the first attendance by default.
  firstVisit: boolean;
  // This package starts on the first attendance unless the seller says otherwise (its policy, or the settings).
  firstVisitDefault: boolean;
  // The most days to wait for the first attendance after the planned start, and what happens after them.
  waitDays: number;
  lapse: 'KEEP_ORIGINAL' | 'START_LAST_DAY';
  // How far ahead and back a chosen start may be; null ahead = no limit.
  futureMaxDays: number | null;
  pastMaxDays: number;
  // The caller holds subscription.start.override and may pass the limits.
  overrideAllowed: boolean;
  today: string;
}

export interface SaleInstalmentOffer {
  // The caller holds subscription.instalment.sell at this branch.
  allowed: boolean;
  maxCount: number;
  intervalDays: number;
  // The smallest first payment at the price staff may sell at without a discount; null when there is no price here.
  minFirst: string | null;
  today: string;
}

// SUB-INST-01: one instalment of a sale on instalments and what the payments so far settle of it.
export interface InstalmentRowResponse {
  seq: number;
  dueDate: string;
  amount: string;
  paid: string;
  remaining: string;
  state: 'PAID' | 'PARTIAL' | 'DUE' | 'OVERDUE' | 'UPCOMING';
}

export interface InstalmentScheduleResponse {
  subscriptionId: string;
  currency: string;
  total: string;
  paid: string;
  remaining: string;
  // Still unpaid of the instalments due by today.
  dueNow: string;
  // A cancelled subscription keeps its schedule for the record; nothing more is due on it.
  closed: boolean;
  earlyPay: boolean;
  canReschedule: boolean;
  today: string;
  rows: InstalmentRowResponse[];
}

// SUB-INST-01: the dashboard warning bar, only while the settings turn it on.
export interface InstalmentsSummaryResponse {
  bannerEnabled: boolean;
  overdueCount: number;
  overdueMembers: number;
  overdueAmount: string;
  currency: string | null;
}

// SUB-RENEW-01: the dashboard card with the subscriptions due for renewal.
export interface RenewalsSummaryResponse {
  cardEnabled: boolean;
  withinDays: number;
  // Subscriptions of the branch's members ending within withinDays and not yet renewed.
  dueCount: number;
}

// SUB-CHANGE-01: the change rules the change form needs, for staff who may change packages (they may not open Settings).
export interface ChangeRulesResponse {
  upgradeEnabled: boolean;
  downgradeEnabled: boolean;
  reasonMode: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  reasons: string[];
  startMode: 'TODAY_FULL' | 'KEEP_END';
  fee: string;
}

export type ChangeDirection = 'UPGRADE' | 'DOWNGRADE';

// A rule the change breaks; subscription.change.override passes it with a written reason.
export interface ChangeRuleBreak {
  rule: 'window' | 'maxCount' | 'stage';
  message: string;
}

// SUB-CHANGE-01: what a change to this package would do, before it is made.
export interface ChangeQuoteResponse {
  direction: ChangeDirection;
  fromPlanId: string;
  toPlanId: string;
  // The new package's list price (for the days to the current end date when the change keeps it).
  listPrice: string;
  credit: string;
  // The new subscription's price after the credit, the change fee, and what the member pays now (both together).
  newPrice: string;
  fee: string;
  total: string;
  // A downgrade credit above the new price: forfeited, or credited to the member's account.
  excess: string;
  excessToBalance: boolean;
  currency: string;
  startDate: string;
  endDate: string;
  remainingDays: number;
  breaks: ChangeRuleBreak[];
  canOverride: boolean;
}

// SUB-CHANGE-01: a change made.
export interface SubscriptionChangeResponse {
  changeId: string;
  direction: ChangeDirection;
  fromSubscriptionId: string;
  toSubscriptionId: string;
  credit: string;
  fee: string;
  newPrice: string;
  excess: string;
  excessToBalance: boolean;
  currency: string;
  startDate: string;
  endDate: string;
  overriddenRules: string[];
  balance: string;
  balanceCurrency: string;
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

// SUB-CANCEL-02: a cancellation asked for while the settings require approval.
export type CancelRequestStatus = 'PENDING_FIRST' | 'PENDING_FINAL' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface CancelRequestResponse {
  id: string;
  status: CancelRequestStatus;
  subscriptionId: string;
  planName: string;
  member: TransferMemberRef;
  reason: string | null;
  overriddenRules: string[];
  /** What the cancel would have credited and charged on the day it was asked; the approval uses that day's settings. */
  estimatedCredit: string;
  estimatedFee: string;
  currency: string;
  requestedById: string;
  requestedAt: string;
  firstApprovedById: string | null;
  firstApprovedAt: string | null;
  decidedById: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** What the final approval credited and charged, and the refund it offers while the settings offer one. */
  result: { credit: string; fee: string; refund: CancelRefundSuggestion | null } | null;
}

export interface SubscriptionCancelResponse extends SubscriptionResponse {
  balance: string;
  balanceCurrency: string;
  // SUB-CANCEL-01: what the cancel credited back and charged, the rules passed with the override permission, and,
  // while the settings offer it, the payments the credit can be refunded to now (each within what is left of it).
  credit: string;
  fee: string;
  overriddenRules: CancelRuleBreak['rule'][];
  refund: CancelRefundSuggestion | null;
}

// SUB-CANCEL-01: a cancellation rule the cancel breaks; subscription.cancel.override passes it with a written reason.
export interface CancelRuleBreak {
  rule: 'window' | 'visit';
  message: string;
}

export interface CancelRefundSuggestion {
  // What can go back now: the member's credit after the cancel, at most what was paid on this subscription.
  amount: string;
  currency: string;
  payments: { paymentId: string; method: string; amount: string }[];
}

// SUB-CANCEL-01: what cancelling this subscription would do, for the cancel form.
export interface CancelQuoteResponse {
  creditMode: 'FULL' | 'UNUSED' | 'NONE';
  credit: string;
  fee: string;
  currency: string;
  remainingDays: number;
  reasonMode: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  reasons: string[];
  refundNow: boolean;
  breaks: CancelRuleBreak[];
  canOverride: boolean;
  /** SUB-CANCEL-02: the settings require approval and this staff member lacks the final approval, so the form sends a request. */
  needsApproval: boolean;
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
