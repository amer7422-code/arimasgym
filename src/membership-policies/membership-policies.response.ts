import type { MembershipPolicyKind, MembershipPolicyStatus, Prisma } from '@prisma/client';
import type { PageResult } from '../common/pagination';

export interface MembershipPolicyListItem {
  id: string;
  code: string;
  name: string;
  kind: MembershipPolicyKind;
  branchId: string | null;
  status: MembershipPolicyStatus;
  currentVersion: number;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface MembershipPolicyVersionResponse {
  id: string;
  version: number;
  schemaVersion: number;
  definition: Prisma.JsonValue;
  createdById: string;
  createdAt: string;
}

export interface MembershipPolicyResponse extends MembershipPolicyListItem {
  current: MembershipPolicyVersionResponse;
}

export type MembershipPolicyPageResponse = PageResult<MembershipPolicyListItem>;
