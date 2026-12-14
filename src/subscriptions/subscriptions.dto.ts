import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { BranchAccess } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';
import { PaginationDto } from '../common/pagination';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreatePlanDto {
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsOptional() @IsUUID() typeId?: string | null;
  @IsOptional() @IsBoolean() showInApp?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(80, { each: true }) highlights?: string[];
  @IsString() @Length(2, 100) name!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(3660) durationDays!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) sessions?: number | null;
  @Matches(MONEY_PATTERN, { message: 'price must be a decimal string like "15000.00"' }) price!: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsIn(['HOME_BRANCH', 'SELECTED_BRANCHES', 'ALL_BRANCHES']) access!: BranchAccess;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('all', { each: true }) allowedBranchIds?: string[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) maxFreezeDays?: number;
}

// Changing a plan affects future sales only; sold subscriptions keep their copy.
export class UpdatePlanDto {
  @IsOptional() @IsString() @Length(2, 100) name?: string;
  @IsOptional() @Matches(MONEY_PATTERN) price?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsUUID() typeId?: string | null;
  @IsOptional() @IsBoolean() showInApp?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(80, { each: true }) highlights?: string[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) maxFreezeDays?: number;
}

export class CreatePlanTypeDto {
  @IsString() @Length(2, 60) name!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) sortOrder?: number;
}

export class UpdatePlanTypeDto {
  @IsOptional() @IsString() @Length(2, 60) name?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class SellSubscriptionDto {
  @IsUUID() memberId!: string;
  @IsUUID() planId!: string;
  @IsUUID() branchId!: string;
  @IsOptional() @Matches(DATE) startDate?: string;
  // Lower than the plan price is a discount and needs discount.apply.
  @IsOptional() @Matches(MONEY_PATTERN) price?: string;
}

export class FreezeDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class CancelDto {
  @IsString() @Length(2, 500) reason!: string;
}

// F-53: a non-negative amount with up to two decimals, in the branch's currency.
export class SetPlanBranchPriceDto {
  @Matches(MONEY_PATTERN, { message: 'price must be a decimal string like "15000.00"' }) price!: string;
}


const REGISTER_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Read-only member-owned subscription register. Branch ownership is resolved
// through Member.homeBranchId, never Subscription.soldAtBranchId.
export class SubscriptionRegisterQueryDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['ACTIVE', 'FROZEN', 'CANCELLED']) status?: 'ACTIVE' | 'FROZEN' | 'CANCELLED';
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @Matches(REGISTER_DATE) startDateFrom?: string;
  @IsOptional() @Matches(REGISTER_DATE) startDateTo?: string;
  @IsOptional() @Matches(REGISTER_DATE) endDateFrom?: string;
  @IsOptional() @Matches(REGISTER_DATE) endDateTo?: string;
}
