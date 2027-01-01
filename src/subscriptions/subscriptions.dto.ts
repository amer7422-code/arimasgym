import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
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
  ValidateNested,
} from 'class-validator';
import type { BranchAccess } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';
import { PaginationDto } from '../common/pagination';
import { VISIT_DAYS_PERIODS, type VisitDaysPeriod } from '../entitlements/visit-days';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// 0 to 100 with up to two decimals, as a string like the money fields.
export const PERCENT_PATTERN = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

export class CreatePlanDto {
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsOptional() @IsUUID() typeId?: string | null;
  @IsOptional() @IsBoolean() showInApp?: boolean;
  @IsString() @Length(2, 100) name!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(3660) durationDays!: number;
  @IsOptional() @Transform(({ value }) => value === null || value === '' ? null : Number(value)) @IsInt() @Min(1) @Max(10000) sessions?: number | null;
  @IsOptional() @Transform(({ value }) => value === null || value === '' ? null : Number(value)) @IsInt() @Min(1) @Max(10000) trainerSessions?: number | null;
  @IsOptional() @IsIn(['ON_EACH_CHECK_IN', 'ON_TRAINING_COMPLETION', 'ONCE_PER_DAY']) trainerSessionDeductionMode?: 'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY';
  @IsOptional() @IsArray() @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) attendanceDays?: number[];
  @IsOptional() @IsBoolean() attendanceDaysEnabled?: boolean;
  @IsOptional() @IsBoolean() attendanceDaysEnforced?: boolean;
  @IsOptional() @IsBoolean() attendanceTimesEnabled?: boolean;
  @IsOptional() @IsBoolean() attendanceTimesEnforced?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(42) accessWindows?: { weekday: number; openMinute: number; closeMinute: number }[];
  // PKG-DAYS-01: attendance days allowed per week, per month or over the subscription; both omitted or null = no limit.
  @IsOptional() @Transform(({ value }) => value === null || value === '' ? null : Number(value)) @IsInt() @Min(1) @Max(3660) visitDaysLimit?: number | null;
  @IsOptional() @IsIn([...VISIT_DAYS_PERIODS]) visitDaysPeriod?: VisitDaysPeriod | null;
  @Matches(MONEY_PATTERN, { message: 'price must be a decimal string like "15000.00"' }) price!: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsIn(['HOME_BRANCH', 'SELECTED_BRANCHES', 'ALL_BRANCHES']) access!: BranchAccess;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('all', { each: true }) allowedBranchIds?: string[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) maxFreezeDays?: number;
  // MEM-ADD-001: largest discount in percent; omitted or null = no cap.
  @IsOptional() @Matches(PERCENT_PATTERN, { message: 'maxDiscountPercent must be between 0 and 100 with up to two decimals' }) maxDiscountPercent?: string | null;
  // MEM-ADD-004: the package needs a guardian's name and phone, whatever the member's age.
  @IsOptional() @IsBoolean() guardianRequired?: boolean;
  // REF-001: friends a member of this package may invite during one subscription.
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) guestPasses?: number;
  // SUB-POINTS-01: points a paid sale of the package earns (0 = none).
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) points?: number;
  // SUB-RENEW-01: the price for a returning customer, below the package price; omitted or null = none.
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'returningPrice must be a decimal string like "12000.00"' }) returningPrice?: string | null;
  // SUB-START-01: INHERIT follows the settings' first-attendance default, ON always starts on it, OFF never does.
  @IsOptional() @IsIn(['INHERIT', 'ON', 'OFF']) firstVisitPolicy?: 'INHERIT' | 'ON' | 'OFF';
  // SUB-INST-01: this package's own minimum first payment for an instalment sale; both null = the settings' minimum.
  @IsOptional() @IsIn(['FIXED', 'PERCENT']) instalmentMinFirstType?: 'FIXED' | 'PERCENT' | null;
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'instalmentMinFirstValue must be a decimal string like "0.00"' }) instalmentMinFirstValue?: string | null;
}

// Changing a plan affects future sales only; sold subscriptions keep their copy.
export class UpdatePlanDto {
  @IsOptional() @IsString() @Length(2, 100) name?: string;
  @IsOptional() @Matches(MONEY_PATTERN) price?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsUUID() typeId?: string | null;
  @IsOptional() @IsBoolean() showInApp?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) maxFreezeDays?: number;
  @IsOptional() @Transform(({ value }) => value === null || value === '' ? null : Number(value)) @IsInt() @Min(1) @Max(10000) trainerSessions?: number | null;
  @IsOptional() @IsIn(['ON_EACH_CHECK_IN', 'ON_TRAINING_COMPLETION', 'ONCE_PER_DAY']) trainerSessionDeductionMode?: 'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY';
  @IsOptional() @IsArray() @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) attendanceDays?: number[];
  @IsOptional() @IsBoolean() attendanceDaysEnabled?: boolean;
  @IsOptional() @IsBoolean() attendanceDaysEnforced?: boolean;
  @IsOptional() @IsBoolean() attendanceTimesEnabled?: boolean;
  @IsOptional() @IsBoolean() attendanceTimesEnforced?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(42) accessWindows?: { weekday: number; openMinute: number; closeMinute: number }[];
  // PKG-DAYS-01: attendance days allowed (new sales only); both null removes the limit.
  @IsOptional() @Transform(({ value }) => value === null || value === '' ? null : Number(value)) @IsInt() @Min(1) @Max(3660) visitDaysLimit?: number | null;
  @IsOptional() @IsIn([...VISIT_DAYS_PERIODS]) visitDaysPeriod?: VisitDaysPeriod | null;
  // null removes the cap.
  @IsOptional() @Matches(PERCENT_PATTERN, { message: 'maxDiscountPercent must be between 0 and 100 with up to two decimals' }) maxDiscountPercent?: string | null;
  // MEM-ADD-004: the package needs a guardian's name and phone, whatever the member's age.
  @IsOptional() @IsBoolean() guardianRequired?: boolean;
  // REF-001: friends a member of this package may invite during one subscription (new sales only).
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) guestPasses?: number;
  // SUB-POINTS-01: points a paid sale of the package earns (0 = none).
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) points?: number;
  // SUB-RENEW-01: the price for a returning customer (new sales only); null removes it.
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'returningPrice must be a decimal string like "12000.00"' }) returningPrice?: string | null;
  // SUB-START-01: the package's first-attendance policy (new sales only).
  @IsOptional() @IsIn(['INHERIT', 'ON', 'OFF']) firstVisitPolicy?: 'INHERIT' | 'ON' | 'OFF';
  // SUB-INST-01: this package's own minimum first payment for an instalment sale; both null = the settings' minimum.
  @IsOptional() @IsIn(['FIXED', 'PERCENT']) instalmentMinFirstType?: 'FIXED' | 'PERCENT' | null;
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'instalmentMinFirstValue must be a decimal string like "0.00"' }) instalmentMinFirstValue?: string | null;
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

// SUB-INST-01: one dated part of a sale on instalments.
export class InstalmentRowDto {
  @Matches(DATE, { message: 'dueDate must be a date like 2026-12-31' }) dueDate!: string;
  @Matches(MONEY_PATTERN, { message: 'amount must be a decimal string like "25000.00"' }) amount!: string;
}

// SUB-INST-01: new dates and amounts for the instalments not yet paid. They add up to what is still owed.
export class RescheduleInstalmentsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(24) @ValidateNested({ each: true }) @Type(() => InstalmentRowDto) rows!: InstalmentRowDto[];
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class SellSubscriptionDto {
  @IsUUID() memberId!: string;
  @IsUUID() planId!: string;
  @IsUUID() branchId!: string;
  @IsOptional() @Matches(DATE) startDate?: string;
  // Lower than the plan price is a discount and needs discount.apply; past the plan's cap also discount.unlimited.
  @IsOptional() @Matches(MONEY_PATTERN) price?: string;
  // MEM-ADD-001: the selling staff member (defaults to the caller), the trainer and the member's source.
  @IsOptional() @IsUUID() sellerId?: string;
  @IsOptional() @IsUUID() trainerId?: string;
  @IsOptional() @IsString() @MaxLength(60) source?: string;
  // MEM-ADD-002: preferences for the trainer.
  @IsOptional() @IsIn(['MORNING', 'AFTERNOON', 'EVENING']) preferredTime?: 'MORNING' | 'AFTERNOON' | 'EVENING';
  @IsOptional() @IsString() @MaxLength(500) trainerNote?: string;
  // The registration rules (identity, guardian, plan age and gender, personal training) apply here too;
  // an overridable one is passed with member.identity.override and this reason.
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
  // SUB-INST-01: sell on instalments while the settings allow it, with subscription.instalment.sell: the dated
  // parts, the first due today and at least the minimum first payment, adding up to the price.
  @IsOptional() @IsArray() @ArrayMinSize(2) @ArrayMaxSize(24) @ValidateNested({ each: true }) @Type(() => InstalmentRowDto) instalments?: InstalmentRowDto[];
  // SUB-START-01: start on the member's first attendance (a start today or later); omitted = the package's policy.
  @IsOptional() @IsBoolean() startOnFirstVisit?: boolean;
  // SUB-REASONS-01: the reason for a discount, when the settings ask for one.
  @IsOptional() @IsString() @MaxLength(500) discountReason?: string;
  // SUB-POINTS-01: the member's points to take off the price, at the active rate of the sale's currency
  // (member.points.redeem). Not for a package change.
  @IsOptional() @IsInt() @Min(1) @Max(10000000) pointsUsed?: number;
  // SMALL-01: a coupon code. It comes off the price after the staff discount and before the points, and needs only the
  // right to sell. Not for a package change.
  @IsOptional() @IsString() @Length(1, 40) couponCode?: string;
}

export class FreezeDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  // MEM-ADD-003: a past start day needs subscription.freeze.backdate and stays within the settings limit.
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) startDate?: string;
  // SUB-FREEZE-01: with subscription.freeze.override, freeze past the count, last-days and minimum rules.
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
}

// SUB-TRANSFER-01: move what is left of a subscription to another member.
export class TransferSubscriptionDto {
  @IsUUID() toMemberId!: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  // The fee to charge; left out, the settings' default applies. Refused when the settings lock the fee.
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'fee must be a decimal string like "25000.00"' }) fee?: string;
  // With subscription.transfer.override, transfer past the branch, remaining-days, debt and no-retransfer rules.
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
}

// SUB-CHANGE-01: what an upgrade or downgrade to another package would cost.
export class ChangeQuoteQueryDto {
  @IsUUID() planId!: string;
}

// SUB-CHANGE-01: upgrade or downgrade a subscription to another package.
export class ChangeSubscriptionDto {
  @IsUUID() planId!: string;
  // The new subscription's price; left out, the package price minus the credit. Lower needs discount.apply.
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'price must be a decimal string like "2500.00"' }) price?: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  // SUB-REASONS-01: the reason for a discount on the new package, when the settings ask for one.
  @IsOptional() @IsString() @MaxLength(500) discountReason?: string;
  // With subscription.change.override, change past the time-window, change-count and package-stage rules.
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
}

// SUB-TRANSFER-02: why a transfer request is refused.
export class RejectTransferRequestDto {
  @IsString() @Length(3, 500) note!: string;
}

// SUB-CANCEL-02: why a cancel request is rejected.
export class RejectCancelRequestDto {
  @IsString() @Length(3, 500) note!: string;
}

export class CancelDto {
  // SUB-CANCEL-01: required unless the settings make the reason optional or hidden.
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  // With subscription.cancel.override, cancel past the time-window and after-visit rules.
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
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
  @IsOptional() @IsIn(['ACTIVE', 'FROZEN', 'CANCELLED', 'SUSPENDED']) status?: 'ACTIVE' | 'FROZEN' | 'CANCELLED' | 'SUSPENDED';
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @Matches(REGISTER_DATE) startDateFrom?: string;
  @IsOptional() @Matches(REGISTER_DATE) startDateTo?: string;
  @IsOptional() @Matches(REGISTER_DATE) endDateFrom?: string;
  @IsOptional() @Matches(REGISTER_DATE) endDateTo?: string;
  // Counter aggregation controls; only the stats endpoint consumes these fields.
  @IsOptional() @IsIn(['all', 'today', '7d', '30d', '90d', 'custom']) period?: 'all' | 'today' | '7d' | '30d' | '90d' | 'custom';
  @IsOptional() @IsIn(['currentBranch', 'accessibleBranches']) dataScope?: 'currentBranch' | 'accessibleBranches';
  @IsOptional() @Matches(REGISTER_DATE) periodFrom?: string;
  @IsOptional() @Matches(REGISTER_DATE) periodTo?: string;
}

// ---------- MEM-ADD-003: subscription actions ----------

export class EditSubscriptionDto {
  // null removes the trainer.
  @IsOptional() @IsUUID() trainerId?: string | null;
  @IsOptional() @IsString() @MaxLength(60) source?: string;
  @IsOptional() @IsIn(['MORNING', 'AFTERNOON', 'EVENING']) preferredTime?: 'MORNING' | 'AFTERNOON' | 'EVENING' | null;
  @IsOptional() @IsString() @MaxLength(500) trainerNote?: string;
  // Moves the whole period; allowed only before the first check-in, and needs a reason.
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) startDate?: string;
  @IsOptional() @IsString() @Length(3, 300) reason?: string;
}

export class UpdateSellerDto {
  @IsUUID() sellerId!: string;
  @IsString() @Length(3, 300) reason!: string;
}

export class SuspendSubscriptionDto {
  @IsString() @Length(3, 300) reason!: string;
}

// SUB-RENEW-01: what selling this package to this member would be, for the sell form.
export class SaleQuoteQueryDto {
  @IsUUID() branchId!: string;
  @IsUUID() memberId!: string;
  @IsUUID() planId!: string;
}

// SUB-RENEW-01: the dashboard card with the subscriptions due for renewal.
export class RenewalsSummaryQueryDto {
  @IsUUID() branchId!: string;
}

export class ExpiringSubscriptionsQueryDto extends PaginationDto {
  @IsUUID() branchId!: string;
  // Days ahead (default from the settings) and days back for already expired ones.
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(90) withinDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(90) expiredDays?: number;
  // Members who already bought a later subscription are left out unless asked for.
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() includeRenewed?: boolean;
}
