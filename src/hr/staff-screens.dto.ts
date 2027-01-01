import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

// HR-SCREENS-06. Each switch is optional, so a client can change one at a time.
export class UpdateStaffScreenSettingsDto {
  @IsOptional() @IsBoolean() tabEmployment?: boolean;
  @IsOptional() @IsBoolean() tabContracts?: boolean;
  @IsOptional() @IsBoolean() tabAttendance?: boolean;
  @IsOptional() @IsBoolean() tabShifts?: boolean;
  @IsOptional() @IsBoolean() tabLeaves?: boolean;
  @IsOptional() @IsBoolean() tabPayslips?: boolean;
  @IsOptional() @IsBoolean() tabChangeLog?: boolean;
  @IsOptional() @IsBoolean() tabDocuments?: boolean;
  @IsOptional() @IsBoolean() tabWarnings?: boolean;
  @IsOptional() @IsBoolean() tabTraining?: boolean;
  @IsOptional() @IsBoolean() reportHeadcount?: boolean;
  @IsOptional() @IsBoolean() reportAttendance?: boolean;
  @IsOptional() @IsBoolean() reportLeaves?: boolean;
  @IsOptional() @IsBoolean() reportPayrollCost?: boolean;
  @IsOptional() @IsBoolean() trainerWorkspace?: boolean;
}

export class StaffReportBranchQueryDto {
  @IsUUID() branchId!: string;
}

export class StaffReportMonthQueryDto {
  @IsUUID() branchId!: string;
  @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(12) month!: number;
}

export class StaffReportYearQueryDto {
  @IsUUID() branchId!: string;
  @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year!: number;
}
