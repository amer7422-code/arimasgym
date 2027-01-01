import type { Gender, PaymentMethod } from '@prisma/client';
import type { MemberListItem } from '../members/members.response';
import type { SubscriptionSaleResponse } from '../subscriptions/subscriptions.response';
import type { AddMemberLayout } from './add-member-layout';
import type { EligibilityIssue } from './eligibility';

// MEM-ADD-001 responses.

// SUB-FREEZE-01: whether the freeze form shows a reason and whether it must be filled.
export type FreezeReasonMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
// SUB-TRANSFER-01: how the transfer fee is set, who pays it and whose sales it counts for.
export type TransferFeeType = 'FIXED' | 'PERCENT';
export type TransferFeePayer = 'RECEIVER' | 'GIVER';
export type TransferFeeCredit = 'ORIGINAL_SELLER' | 'TRANSFER_STAFF';

export interface SubscriptionSettingsResponse {
  subscriptionOptional: boolean;
  requireIdentity: boolean;
  requireGuardianForMinors: boolean;
  ptRequiresGymMembership: boolean;
  ptMinAge: number;
  ptPlanTypeIds: string[];
  sources: string[];
  // MEM-ADD-002.
  healthProfileMode: 'OFF' | 'OPTIONAL' | 'REQUIRED';
  defaultFollowUpDays: number | null;
  helpVideoUrl: string | null;
  trainerCapacity: number;
  // MEM-ADD-003.
  freezeBackdateMaxDays: number;
  expiringWindowDays: number;
  // MEM-ADD-004.
  requirePhoto: boolean;
  requireGender: boolean;
  requireBirthDate: boolean;
  requireEmergencyContact: boolean;
  // REF-001.
  inviteFriendEnabled: boolean;
  inviteValidDays: number;
  referralRewardDays: number;
  // SUB-INVITES-01: 11. Invitation policy.
  invitePassEnabled: boolean;
  inviteValidUnit: 'DAYS' | 'HOURS';
  inviteAnyBranch: boolean;
  guestInviteLimitEnabled: boolean;
  guestInviteMax: number;
  guestInviteReset: 'CALENDAR_MONTH' | 'CALENDAR_YEAR' | 'NEVER';
  staffInviteLimitEnabled: boolean;
  staffInviteMax: number;
  staffInvitePeriod: 'DAY' | 'WEEK' | 'MONTH';
  staffReinviteBlock: boolean;
  inviteNationalIdPolicy: 'ALLOW' | 'WARN' | 'BLOCK';
  inviteOverrideRequestsEnabled: boolean;
  // SUB-POINTS-01: 12. Rewards and points.
  pointsEnabled: boolean;
  pointsPerVisit: number;
  pointsPerFreeDay: number;
  /** 0 = points never expire. */
  pointsExpiryDays: number;
  pointsRenewalEnabled: boolean;
  /** A renewal earns only this many days or fewer before the current subscription ends; 0 = any time. */
  pointsRenewalDays: number;
  pointsReminderEnabled: boolean;
  pointsInviteEnabled: boolean;
  pointsPerInvite: number;
  // MEM-APP-PHOTO.
  memberPhotoSelfService: boolean;
  // MEM-ADD-005: every field and button of the add-member screen with its mode, and the extra rules.
  addMemberLayout: AddMemberLayout;
  // SUB-FREEZE-01: the freeze section.
  freezeDefaultMaxDays: number;
  freezeMinDaysEnabled: boolean;
  freezeMinDays: number;
  freezeMaxCount: number;
  freezeBlockLastDays: number;
  freezeReasonMode: FreezeReasonMode;
  freezeReasons: string[];
  freezeBackdateReasonRequired: boolean;
  freezeExhaustedAlert: boolean;
  // SUB-TRANSFER-01: the transfers-between-members section.
  transferEnabled: boolean;
  transferOtherBranch: boolean;
  transferMinRemainingDays: number;
  transferBlockDebt: boolean;
  transferNoRetransfer: boolean;
  transferQueueAfterActive: boolean;
  transferReasonMode: FreezeReasonMode;
  transferReasons: string[];
  transferMoveTrainerSessions: boolean;
  transferMoveGuestPasses: boolean;
  transferMoveFreeze: boolean;
  transferMoveServices: boolean;
  transferKeepTrainer: boolean;
  transferFeeType: TransferFeeType;
  /** An amount for FIXED, a percent of the subscription's price for PERCENT. */
  transferFeeValue: string;
  transferFeeLocked: boolean;
  transferFeePayer: TransferFeePayer;
  transferFeeCredit: TransferFeeCredit;
  transferFeeInSalesTotal: boolean;
  transferFeeBySeller: boolean;
  transferApprovalRequired: boolean;
  transferApprovalFirstStep: boolean;
  // SUB-CHANGE-01: the upgrade-and-change section.
  changeUpgradeEnabled: boolean;
  changeDowngradeEnabled: boolean;
  changeCreditMode: 'PAID' | 'LIST' | 'NONE';
  changeTransferredCredit: 'TRANSFER_FEE' | 'ORIGINAL_PAID';
  changeStartMode: 'TODAY_FULL' | 'KEEP_END';
  changeFee: string;
  changeDowngradeExcess: 'FORFEIT' | 'MEMBER_BALANCE';
  changeMaxCount: number;
  changeLockEdit: boolean;
  changeWindowEnabled: boolean;
  changeUpgradeDays: number;
  changeDowngradeDays: number;
  changeStageTypeIds: string[];
  changeReasonMode: FreezeReasonMode;
  changeReasons: string[];
  changeCommission: 'ORIGINAL_SELLER' | 'CHANGE_STAFF';
  changeHistoryEnabled: boolean;
  changeHistoryThreshold: number;
  // SUB-CANCEL-01: 5. Refunds and cancellations.
  cancelCreditMode: 'FULL' | 'UNUSED' | 'NONE';
  cancelFeeType: 'FIXED' | 'PERCENT';
  cancelFeeValue: string;
  cancelWindowEnabled: boolean;
  cancelWindowDays: number;
  cancelBlockAfterVisit: boolean;
  cancelRefundNow: boolean;
  cancelReasonMode: FreezeReasonMode;
  cancelReasons: string[];
  // SUB-CANCEL-02: cancellations need approval, with an optional first approval before the final one.
  cancelApprovalRequired: boolean;
  cancelApprovalFirstStep: boolean;
  // SUB-START-01: the start-and-first-attendance section.
  startFutureMaxDays: number | null;
  startPastMaxDays: number;
  firstVisitStart: boolean;
  firstVisitWaitDays: number;
  firstVisitLapse: 'KEEP_ORIGINAL' | 'START_LAST_DAY';
  noShowFollowUp: boolean;
  noShowDays: number;
  // SUB-PLANS-01: the package policy section.
  planTypesFirst: boolean;
  overlapByType: boolean;
  // PKG-DAYS-01: packages may limit attendance days; false hides the limit and the door counts none.
  visitDaysEnabled: boolean;
  // FIT-PLANS-01: a sale gives the member the package's workout and meal templates; the member app shows a member's plans.
  assignPlanTemplates: boolean;
  memberAppFitnessPlans: boolean;
  // SUB-REASONS-01: the reasons for financial changes.
  discountReasonMode: FreezeReasonMode;
  discountReasons: string[];
  refundReasons: string[];
  creditNoteReasons: string[];
  saleCancelReasons: string[];
  sellerChangeReasons: string[];
  rescheduleReasonMode: FreezeReasonMode;
  rescheduleReasons: string[];
  // SUB-RENEW-01: the renewals-and-returning-customers section.
  renewAutoTag: boolean;
  renewDashboardCard: boolean;
  returningDays: number;
  // SUB-INST-01: the instalments-and-debt section.
  instalmentsEnabled: boolean;
  instalmentMaxCount: number;
  instalmentIntervalDays: number;
  instalmentMinFirstType: 'FIXED' | 'PERCENT';
  instalmentMinFirstValue: string;
  instalmentEarlyPay: boolean;
  instalmentBell: boolean;
  instalmentRemindDays: number;
  instalmentOverdueBanner: boolean;
  // SUB-INST-02: the steps for a late instalment.
  instalmentGraceDays: number;
  instalmentFollowUp: boolean;
  instalmentFollowUpDays: number;
  instalmentBookingBlock: boolean;
  instalmentBookingBlockDays: number;
  instalmentEntryStop: boolean;
  instalmentEntryStopDays: number;
  updatedAt: string;
}

// SUB-CHANGE-01: how many packages got the days.
export interface PlanChangeDaysResponse {
  updated: number;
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
    canFollowUp: boolean;
    canWriteHealth: boolean;
    // SUB-INST-01: may sell on instalments (while the settings turn instalments on).
    canSellInstalments: boolean;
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
    guardianRequired: boolean;
  }[];
  // HR-STAFF-02: sales is true for staff classified as sales; they come first.
  sellers: { id: string; name: string; sales: boolean }[];
  // Trainers at the branch, fewest active members first. The suggestion is the first one below capacity.
  trainers: { id: string; name: string; activeMembers: number; capacity: number }[];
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
  // MEM-ADD-002: the follow-up planned at registration and how much of the health profile was filled in.
  followUpId: string | null;
  healthProfile: { answered: number; total: number } | null;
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
