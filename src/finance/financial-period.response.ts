import type { FinancialPeriodMode, FinancialPeriodStatus } from '@prisma/client';

export interface FinancialPeriodResponse {
  id: string;
  branchId: string;
  name: string;
  startsOn: Date;
  endsOn: Date;
  status: FinancialPeriodStatus;
  closedAt: Date | null;
  closedById: string | null;
  closeReason: string | null;
  reopenedAt: Date | null;
  reopenedById: string | null;
  reopenReason: string | null;
  createdById: string | null;
  isAutomated: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface FinancialPeriodSettingsResponse {
  branchId: string;
  mode: FinancialPeriodMode;
  autoDailyEffectiveFrom: Date | null;
  updatedById: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}
