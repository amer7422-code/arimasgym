import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';

const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const toInt = ({ value }: { value: unknown }) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;

// Amounts travel as strings with at most two decimals. An adjustment may be negative (money taken back).
export const PAYROLL_AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;
export const PAYROLL_SIGNED_AMOUNT = /^-?\d{1,10}(\.\d{1,2})?$/;

export const MANUAL_LINE_KINDS = ['ALLOWANCE', 'BONUS', 'DEDUCTION', 'ADJUSTMENT'] as const;
export type ManualLineKind = (typeof MANUAL_LINE_KINDS)[number];
export const PAYROLL_METHODS = ['CASH', 'BANK_TRANSFER', 'MOBILE_WALLET'] as const;
export type PayrollMethod = (typeof PAYROLL_METHODS)[number];

export class PayrollPeriodsQueryDto {
  @IsUUID() branchId!: string;
  @IsOptional() @Transform(toInt) @IsInt() @Min(2000) @Max(2100) year?: number;
}

// Calculates the month for the first time, or again while it waits for review. Manual lines and waived automatic
// lines stay; everything else is rebuilt from contracts, attendance and leave.
export class CalculatePayrollDto {
  @IsUUID() branchId!: string;
  @IsInt() @Min(2000) @Max(2100) year!: number;
  @IsInt() @Min(1) @Max(12) month!: number;
}

export class AddPayrollLineDto {
  @IsUUID() slipId!: string;
  @IsIn(MANUAL_LINE_KINDS) kind!: ManualLineKind;
  @IsString() @Transform(clean) @Length(2, 80) label!: string;
  @IsString() @Matches(PAYROLL_SIGNED_AMOUNT) amount!: string;
  @IsString() @Transform(clean) @Length(3, 300) reason!: string;
}

// Removing a line always says why. A manual line is deleted; an automatic one stays, marked waived.
export class RemovePayrollLineDto {
  @IsString() @Transform(clean) @Length(3, 300) reason!: string;
}

export class ReturnPayrollDto {
  @IsString() @Transform(clean) @Length(3, 300) note!: string;
}

export class PayPayrollDto {
  @IsIn(PAYROLL_METHODS) method!: PayrollMethod;
  @IsOptional() @IsString() @Transform(clean) @Length(0, 80) reference?: string;
}

export class UpdatePayrollSettingsDto {
  @IsOptional() @IsIn(['THIRTY', 'MONTH_DAYS']) dayDivisor?: 'THIRTY' | 'MONTH_DAYS';
  @IsOptional() @IsIn(['OUTSIDE_DRAWER', 'OPEN_DRAWER']) cashSource?: 'OUTSIDE_DRAWER' | 'OPEN_DRAWER';
  @IsOptional() @IsBoolean() deductUnpaidLeave?: boolean;
  @IsOptional() @IsBoolean() deductAbsence?: boolean;
  @IsOptional() @IsBoolean() staffSeePayslips?: boolean;
  @IsOptional() @IsBoolean() referenceRequired?: boolean;
  @IsOptional() @IsBoolean() reviewerMayApprove?: boolean;
}

export class MyPayrollQueryDto {
  @Transform(toInt) @IsInt() @Min(2000) @Max(2100) year!: number;
}

