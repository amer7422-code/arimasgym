import type { BranchAccess, Gender, IdentityDocumentType, MemberStatus } from '@prisma/client';
import type { SubscriptionState } from '../subscriptions/state';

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

export interface MemberPageResponse {
  total: number;
  page: number;
  pageSize: number;
  items: MemberListItem[];
}

export interface MemberSubscriptionSummary {
  id: string;
  planName: string;
  startDate: string;
  endDate: string;
  state: SubscriptionState;
  price?: string;
  currency?: string;
  access: BranchAccess;
  remainingSessions: number | null;
  // MEM-ADD-003: what the edit and seller screens show; nothing here is financial.
  sellerId: string | null;
  trainerId: string | null;
  source: string | null;
  preferredTime: string | null;
  trainerNote: string | null;
  // SUB-TRANSFER-01: the member this subscription was transferred to (it is then CANCELLED), or came from.
  transferredTo: MemberRef | null;
  transferredFrom: MemberRef | null;
  // SUB-TRANSFER-02: the transfer request waiting for approval, if there is one.
  pendingTransfer: PendingTransferRequest | null;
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
export interface MemberPhotoResponse {
  image: string;
  updatedAt: string;
}
