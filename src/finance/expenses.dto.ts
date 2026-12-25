import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { MONEY_PATTERN } from '../common/money';
import { PaginationDto } from '../common/pagination';

const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// EXP-01. A card goes through the club's card clearing account, which is money coming in, so it does not pay expenses.
export const EXPENSE_METHODS = ['CASH', 'BANK_TRANSFER', 'MOBILE_WALLET'] as const;
export type ExpenseMethod = (typeof EXPENSE_METHODS)[number];
export const EXPENSE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'REVERSED'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export class ListExpensesDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(EXPENSE_STATUSES) status?: ExpenseStatus;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsIn(EXPENSE_METHODS) method?: ExpenseMethod;
  // The day on the receipt, both ends included.
  @IsOptional() @Matches(DAY, { message: 'from must be YYYY-MM-DD' }) from?: string;
  @IsOptional() @Matches(DAY, { message: 'to must be YYYY-MM-DD' }) to?: string;
  // Expense number, who was paid, reference or note.
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class RecordExpenseDto {
  @IsUUID() branchId!: string;
  @IsUUID() categoryId!: string;
  @Matches(MONEY_PATTERN, { message: 'amount looks like 1500.00' }) amount!: string;
  @IsIn(EXPENSE_METHODS) method!: ExpenseMethod;
  @Matches(DAY, { message: 'spentOn must be YYYY-MM-DD' }) spentOn!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(120) payee?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) reference?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class ApproveExpenseDto {
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class RejectExpenseDto {
  @IsString() @Transform(clean) @Length(3, 500) note!: string;
}

export class ReverseExpenseDto {
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}

export class ExpenseSettingsQueryDto {
  @IsUUID() branchId!: string;
}

export class UpdateExpenseSettingsDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  // In the branch's currency. An expense above it waits for approval; 0 means every expense waits.
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'approvalLimit looks like 500.00' }) approvalLimit?: string;
  @IsOptional() @IsBoolean() referenceRequired?: boolean;
  @IsOptional() @IsBoolean() payeeRequired?: boolean;
  @IsOptional() @IsBoolean() noteRequired?: boolean;
  // How many days back the day on the receipt may be; 0 means today only.
  @IsOptional() @IsInt() @Min(0) @Max(366) backdateDays?: number;
}

export class CreateExpenseCategoryDto {
  @IsString() @Transform(clean) @Length(2, 80) nameAr!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) nameEn?: string;
  @IsString() @Length(1, 20) accountCode!: string;
}

export class UpdateExpenseCategoryDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 80) nameAr?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) nameEn?: string;
  @IsOptional() @IsString() @Length(1, 20) accountCode?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
