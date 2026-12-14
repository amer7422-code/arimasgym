import type { BranchAccess } from '@prisma/client';
import type { SubscriptionState } from '../subscriptions/state';

export interface MemberAppSubscriptionSummary {
  planName: string;
  startDate: string;
  endDate: string;
  state: SubscriptionState;
  remainingSessions: number | null;
  access: BranchAccess;
}

export interface MemberAppProfileResponse {
  memberNo: number;
  fullName: string;
  phone: string;
  homeBranch: string;
  balance: string;
  balanceCurrency: string;
  subscriptions: MemberAppSubscriptionSummary[];
}

export interface MemberQrResponse {
  token: string;
  expiresAt: string;
}

export interface MemberVisitResponse {
  at: Date;
  branch: string;
}

export interface MemberAppPackageCard {
  id: string;
  name: string;
  typeName: string | null;
  durationDays: number;
  sessions: number | null;
  price: string;
  currency: string;
  highlights: string[];
}
