import type { MemberStatus } from "@prisma/client";
import type { DuplicateReason, MergeBlocker } from "./member-merge.rules";

// SMALL-01: the review of duplicates, the merge and the export.

export interface DuplicateMember {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string | null;
  status: MemberStatus;
  birthDate: string | null;
  homeBranchId: string;
  homeBranchName: string;
  createdAt: string;
  subscriptions: number;
  /** The last day of the latest subscription; null when there was none. */
  lastEndDate: string | null;
}

export interface DuplicatePairResponse {
  reasons: DuplicateReason[];
  /** The one proposed to stay: the longer history, then the older file. */
  first: DuplicateMember;
  second: DuplicateMember;
  actions: { merge: boolean; dismiss: boolean };
}

export interface DuplicatesResponse {
  total: number;
  /** The list stops at a limit; total still counts every pair. */
  cut: boolean;
  pairs: DuplicatePairResponse[];
}

export interface MergeMoves {
  subscriptions: number;
  points: number;
  bookings: number;
  followUps: number;
  fitnessPlans: number;
  feedback: number;
  tasks: number;
}

export interface MergePreviewResponse {
  keep: DuplicateMember;
  duplicate: DuplicateMember;
  moves: MergeMoves;
  /** What stays on the closed file. */
  stays: { payments: number; invoices: number; visits: number };
  /** Empty details of the kept file that the duplicate fills. */
  fills: string[];
  blockers: MergeBlocker[];
  /** What the duplicate owes (positive) or has with the club (negative), only when it stops the merge. */
  balances: { currency: string; amount: string }[];
}

export interface MergeResponse {
  keptId: string;
  closedId: string;
  closedMemberNo: number;
  moves: MergeMoves;
}

export interface OverlapSubscription {
  id: string;
  planName: string;
  typeName: string | null;
  startDate: string;
  endDate: string;
  frozen: boolean;
}

export interface OverlapRow {
  memberId: string;
  memberNo: number;
  fullName: string;
  homeBranchId: string;
  homeBranchName: string;
  first: OverlapSubscription;
  second: OverlapSubscription;
  sameType: boolean;
  /** The days both run. */
  from: string;
  to: string;
  days: number;
}

export interface OverlapsResponse {
  total: number;
  cut: boolean;
  /** The package policy lets different types run together, so only the same type is a mistake. */
  overlapByType: boolean;
  rows: OverlapRow[];
}

export interface MemberExportRow {
  memberNo: number;
  fullName: string;
  phone: string | null;
  status: MemberStatus;
  gender: string | null;
  birthDate: string | null;
  branch: string;
  joinedOn: string;
  planName: string | null;
  startDate: string | null;
  endDate: string | null;
  points: number;
  /** Left out for staff without member.contact.read. */
  email?: string | null;
  /** In the branch's currency; left out for staff without member.finance.read. */
  balance?: string;
  currency?: string;
}

export interface MembersExportResponse {
  total: number;
  cut: boolean;
  rows: MemberExportRow[];
}
