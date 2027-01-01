import type { BranchAccess, Gender, IdentityDocumentType, MemberStatus } from '@prisma/client';
import type { SubscriptionState } from '../subscriptions/state';
import type { VisitDaysUsage } from '../entitlements/visit-days';

export interface MemberListItem {
  id: string;
  memberNo: number;
  fullName: string;
  // MEM-ADD-005: null when the member was added without a phone.
  phone: string | null;
  status: MemberStatus;
  homeBranchId: string;
  homeBranch: { code: string; name: string };
}

// SMALL-01: in the list, a file closed by a merge names the member who stayed.
export interface MemberSearchItem extends MemberListItem {
  mergedInto: MemberRef | null;
}

export interface MemberPageResponse {
  total: number;
  page: number;
  pageSize: number;
  items: MemberSearchItem[];
}

export interface MemberSubscriptionSummary {
  id: string;
  // SUB-CHANGE-01: the change form leaves the current package out of its list.
  planId: string;
  planName: string;
  startDate: string;
  endDate: string;
  state: SubscriptionState;
  price?: string;
  currency?: string;
  access: BranchAccess;
  remainingSessions: number | null;
  // TRN-SESS-01: null when the package carries no trainer sessions.
  remainingTrainerSessions: number | null;
  // PKG-DAYS-01: attendance days used and left in the current period; null when the subscription has no limit.
  visitDays: VisitDaysUsage | null;
  // MEM-ADD-003: what the edit and seller screens show; nothing here is financial.
  sellerId: string | null;
  trainerId: string | null;
  source: string | null;
  preferredTime: string | null;
  trainerNote: string | null;
  // SUB-TRANSFER-01: the member this subscription was transferred to (it is then CANCELLED), or came from.
  transferredTo: MemberRef | null;
  transferredFrom: MemberRef | null;
  // SUB-CHANGE-01: package changes this subscription went through, whether a change made it (and which way) or
  // closed it, and whether the settings lock its editing.
  changeCount: number;
  changedBy: 'UPGRADE' | 'DOWNGRADE' | null;
  changedAway: 'UPGRADE' | 'DOWNGRADE' | null;
  editLocked: boolean;
  // SUB-RENEW-01: the sale renewed a subscription of the same package type, and it was sold to a returning customer.
  isRenewal: boolean;
  isReturning: boolean;
  // SUB-START-01: the subscription waits for the member's first attendance from its planned start until
  // firstVisitBy, the last day it still counts.
  awaitingFirstVisit: boolean;
  plannedStartDate: string | null;
  firstVisitBy: string | null;
  // SUB-INST-01: the instalments of a sale on instalments; 0 for any other sale.
  instalmentCount: number;
  // SMALL-01: the coupon of the sale; null when there was none.
  couponCode: string | null;
  // SUB-TRANSFER-02: the transfer request waiting for approval, if there is one.
  pendingTransfer: PendingTransferRequest | null;
  // SUB-CANCEL-02: the cancel request waiting for approval, if any.
  pendingCancel: PendingCancelRequest | null;
}

export interface PendingCancelRequest {
  id: string;
  status: 'PENDING_FIRST' | 'PENDING_FINAL';
  reason: string | null;
  estimatedCredit: string;
  estimatedFee: string;
  currency: string;
  requestedById: string;
  requestedAt: string;
  firstApprovedById: string | null;
}

// SUB-CHANGE-01: one package change in the member's history. Amounts need member.finance.read.
export interface MemberChangeEntry {
  id: string;
  direction: 'UPGRADE' | 'DOWNGRADE';
  fromPlanName: string;
  toPlanName: string;
  credit: string | null;
  fee: string | null;
  newPrice: string | null;
  currency: string;
  reason: string | null;
  createdById: string | null;
  createdAt: string;
}

export interface PendingTransferRequest {
  id: string;
  status: 'PENDING_FIRST' | 'PENDING_FINAL';
  toMember: MemberRef;
  reason: string | null;
  requestedById: string;
  requestedAt: string;
  firstApprovedById: string | null;
}

export interface MemberRef {
  id: string;
  memberNo: number;
  fullName: string;
}

export interface MemberDetailResponse {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string | null;
  // MEM-ADD-005: null for staff without member.contact.read.
  email: string | null;
  gender: Gender | null;
  birthDate: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  // MEM-ADD-001.
  identityType: IdentityDocumentType | null;
  // Null for staff without member.identity.read; identityOnFile still says whether one is stored.
  identityNumber: string | null;
  identityOnFile: boolean;
  // Guardian and emergency contact are null for staff without member.contact.read.
  contactsHidden: boolean;
  // MEM-ADD-004: a photo is stored; GET /members/:id/photo returns it.
  hasPhoto: boolean;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianRelation: string | null;
  status: MemberStatus;
  notes: string | null;
  homeBranchId: string;
  homeBranch: { code: string; name: string; currency: string };
  balance?: string;
  balanceCurrency?: string;
  subscriptions: MemberSubscriptionSummary[];
  // SUB-CHANGE-01: the member's package changes, the indicator when they reach the settings' number, and the history
  // (null while the settings do not show it).
  changeCount: number;
  changeIndicator: boolean;
  changeHistory: MemberChangeEntry[] | null;
  // SMALL-01: the member this file was merged into (it is then closed), and the files merged into this one.
  mergedInto: MemberRef | null;
  mergedAt: string | null;
  mergeReason: string | null;
  mergedFrom: MemberRef[];
  createdAt: Date;
}

export interface MemberStatementLine {
  branchId: string;
  postedAt: Date;
  sourceType: string;
  sourceId: string | null;
  memo: string | null;
  charge: string;
  credit: string;
  balance: string;
  currency: string;
}

// MEM-ADD-004.
// SUB-POINTS-01: the member's points, the last 50 changes, and what the reader may do with them.
export interface MemberPointEntryResponse {
  id: string;
  kind: 'SALE' | 'VISIT' | 'ADJUST' | 'INVITE' | 'RETURN' | 'REDEEM' | 'DISCOUNT' | 'EXPIRE' | 'REVERSE';
  /** Positive when earned, negative when spent. */
  points: number;
  earnedOn: string;
  expiresOn: string | null;
  /** A change by hand: its reason. A redeem: the number of free days. */
  reason: string | null;
  subscriptionId: string | null;
  createdAt: string;
}

export interface MemberPointsResponse {
  enabled: boolean;
  balance: number;
  pointsPerFreeDay: number;
  /** 0 = points never expire. */
  expiryDays: number;
  freeDaysAvailable: number;
  /** The next points to expire, and their last day plus one. */
  nextExpiry: { points: number; on: string } | null;
  canRedeem: boolean;
  canAdjust: boolean;
  /** The active "points = amount" rates a sale can take points off its price at, one a currency. */
  discountRates: { currency: string; amount: string; points: number }[];
  entries: MemberPointEntryResponse[];
}

export interface PointRateResponse {
  id: string;
  currency: string;
  amount: string;
  points: number;
  isActive: boolean;
  updatedAt: string;
}

export interface PointRatesResponse {
  rates: PointRateResponse[];
  /** The currencies the active branches sell in. */
  currencies: string[];
}

export interface MemberPhotoResponse {
  image: string;
  updatedAt: string;
}
