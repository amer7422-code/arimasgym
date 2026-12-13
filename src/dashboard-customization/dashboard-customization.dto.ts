import { IsBoolean, IsIn, IsString, MaxLength } from 'class-validator';
import type { StaffRole } from '@prisma/client';

const ROLES: StaffRole[] = ['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'];

export class SetDashboardCustomizationAccessDto {
  @IsIn(['ROLE', 'USER'])
  subjectType!: 'ROLE' | 'USER';

  @IsString()
  @MaxLength(80)
  subjectKey!: string;

  @IsBoolean()
  enabled!: boolean;
}
