import type { BranchAccess } from '@prisma/client';
import type { VisitDaysUsage } from '../entitlements/visit-days';
import type { SubscriptionState } from '../subscriptions/state';

export interface MemberAppSubscriptionSummary {
  planName: string;
  startDate: string;
  endDate: string;
  state: SubscriptionState;
  remainingSessions: number | null;
  // PKG-DAYS-01: attendance days used and left in the current period; null when the subscription has no limit.
  visitDays: VisitDaysUsage | null;
  access: BranchAccess;
}

export interface MemberAppProfileResponse {
  memberNo: number;
  fullName: string;
  phone: string | null;
  homeBranch: string;
  balance: string;
  balanceCurrency: string;
  subscriptions: MemberAppSubscriptionSummary[];
  // MEM-APP-PHOTO: whether a photo is on file, and whether the club lets the member change it here.
  hasPhoto: boolean;
  canChangePhoto: boolean;
}

export interface MemberAppPhotoResponse {
  image: string;
  updatedAt: string;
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
}
