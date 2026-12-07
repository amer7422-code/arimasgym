import type { StaffRole, UserStatus } from '@prisma/client';

export interface BranchResponse {
  id: string;
  code: string;
  name: string;
  timezone: string;
  currency: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
}

export interface StaffAssignmentResponse {
  role: StaffRole;
  branchId: string | null;
  branch: { code: string; name: string } | null;
}

export interface StaffResponse {
  id: string;
  fullName: string | null;
  phone: string;
  email: string | null;
  status: UserStatus;
  lastLoginAt: Date | null;
  staffAssignments: StaffAssignmentResponse[];
}

export interface ResetStaffPasswordResponse {
  ok: true;
}
