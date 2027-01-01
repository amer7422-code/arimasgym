import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { Gender, IdentityDocumentType, PaymentMethod } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';
import { IDENTITY_TYPES } from '../members/members.dto';
import { CreateFollowUpDto, HealthProfileDto, TIMES_OF_DAY, type TimeOfDay } from '../member-care/member-care.dto';
import { PERCENT_PATTERN } from '../subscriptions/subscriptions.dto';
import { INVITE_CODE_PATTERN } from '../members/referrals';
import { EMAIL_PATTERN } from './add-member-layout';
import { PHOTO_MAX_LENGTH, PHOTO_PATTERN } from './eligibility';

// MEM-ADD-001: the two-step add-member flow. Step 1 is the member, step 2 the optional subscription and payment.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const METHODS: PaymentMethod[] = ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_WALLET'];

export class EnrollmentMemberDto {
  @IsString() @Length(2, 120) fullName!: string;
  // MEM-ADD-005: may be left out only when the owner made the phone optional on the add-member screen.
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MaxLength(254) @Matches(EMAIL_PATTERN, { message: 'email is not a valid address' }) email?: string;
  // MEM-ADD-005: the invite a friend code (INV-...) the new member brings; links them to the member who invited them.
  @IsOptional() @IsString() @Matches(INVITE_CODE_PATTERN, { message: 'inviteCode looks like INV- and eight letters or digits' }) inviteCode?: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE']) gender?: Gender;
  @IsOptional() @IsDateString({ strict: true }) birthDate?: string;
  @IsOptional() @IsString() @MaxLength(120) emergencyContactName?: string;
  @IsOptional() @IsString() @MaxLength(30) emergencyContactPhone?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsIn(IDENTITY_TYPES) identityType?: IdentityDocumentType;
  @IsOptional() @IsString() @Length(3, 40) identityNumber?: string;
  @IsOptional() @IsString() @Length(2, 120) guardianName?: string;
  @IsOptional() @IsString() @MaxLength(30) guardianPhone?: string;
  @IsOptional() @IsString() @MaxLength(40) guardianRelation?: string;
  // MEM-ADD-004: PNG, JPEG or WebP data URL; the screen shrinks the picture first.
  @IsOptional() @IsString() @MaxLength(PHOTO_MAX_LENGTH) @Matches(PHOTO_PATTERN, { message: 'photo must be a PNG, JPEG or WebP image' }) photo?: string;
}

export class EnrollmentPaymentDto {
  @IsIn(METHODS) method!: PaymentMethod;
  @Matches(MONEY_PATTERN, { message: 'amount must be a decimal string like "15000.00"' }) amount!: string;
  @IsOptional() @IsString() @MaxLength(100) reference?: string;
}

export class EnrollmentSubscriptionDto {
  @IsUUID() planId!: string;
  @IsOptional() @Matches(DATE) startDate?: string;
  // One of the two; the other is worked out on the server.
  @IsOptional() @Matches(PERCENT_PATTERN, { message: 'discountPercent must be between 0 and 100 with up to two decimals' }) discountPercent?: string;
  @IsOptional() @Matches(MONEY_PATTERN) discountAmount?: string;
  @IsOptional() @IsUUID() sellerId?: string;
  @IsOptional() @IsUUID() trainerId?: string;
  @IsOptional() @IsString() @MaxLength(60) source?: string;
  // FULL: the payments add up to the final price. PARTIAL: less is paid now and the rest stays owed.
  @IsIn(['FULL', 'PARTIAL']) paymentMode!: 'FULL' | 'PARTIAL';
  @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => EnrollmentPaymentDto) payments!: EnrollmentPaymentDto[];
  @IsOptional() @IsString() @MaxLength(500) paymentNote?: string;
  // SUB-INST-01: with a partial payment, the number of instalments, first payment included. The rest is split
  // equally, every interval of the subscription settings, while instalments are turned on there.
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(24) instalmentCount?: number;
  // SUB-REASONS-01: the reason for a discount, when the settings ask for one.
  @IsOptional() @IsString() @MaxLength(500) discountReason?: string;
  // SMALL-01: a coupon code, off the price after the discount above.
  @IsOptional() @IsString() @Length(1, 40) couponCode?: string;
  // SUB-START-01: start on the member's first attendance (a start today or later); omitted = the package's policy.
  @IsOptional() @IsBoolean() startOnFirstVisit?: boolean;
  // MEM-ADD-002: extra preferences for the trainer.
  @IsOptional() @IsIn(TIMES_OF_DAY) preferredTime?: TimeOfDay;
  @IsOptional() @IsString() @MaxLength(500) trainerNote?: string;
}

export class CreateEnrollmentDto {
  @IsUUID() branchId!: string;
  @ValidateNested() @Type(() => EnrollmentMemberDto) member!: EnrollmentMemberDto;
  @IsOptional() @ValidateNested() @Type(() => EnrollmentSubscriptionDto) subscription?: EnrollmentSubscriptionDto;
  // Needed, with member.identity.override, to save past a rule that allows an override.
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
  // The draft this form came from; deleted when the member is saved.
  @IsOptional() @IsUUID() draftId?: string;
  // MEM-ADD-002: needs member.followup.manage and member.health.write respectively.
  @IsOptional() @ValidateNested() @Type(() => CreateFollowUpDto) followUp?: CreateFollowUpDto;
  @IsOptional() @ValidateNested() @Type(() => HealthProfileDto) healthProfile?: HealthProfileDto;
}

export class EnrollmentQuoteDto {
  @IsUUID() branchId!: string;
  @IsUUID() planId!: string;
  @IsOptional() @Matches(DATE) startDate?: string;
  @IsOptional() @Matches(PERCENT_PATTERN, { message: 'discountPercent must be between 0 and 100 with up to two decimals' }) discountPercent?: string;
  @IsOptional() @Matches(MONEY_PATTERN) discountAmount?: string;
  // What step 1 knows about the member, for the eligibility notes.
  @IsOptional() @IsIn(['MALE', 'FEMALE']) gender?: Gender;
  @IsOptional() @IsDateString({ strict: true }) birthDate?: string;
  @IsOptional() @IsBoolean() hasIdentity?: boolean;
  @IsOptional() @IsBoolean() hasGuardian?: boolean;
}

export class SaveEnrollmentDraftDto {
  @IsUUID() branchId!: string;
  @IsString() @Length(1, 120) title!: string;
  @IsObject() data!: Record<string, unknown>;
}

export class UpdateEnrollmentDraftDto {
  @IsString() @Length(1, 120) title!: string;
  @IsObject() data!: Record<string, unknown>;
}

export class ListEnrollmentDraftsDto {
  @IsUUID() branchId!: string;
}

export class EnrollmentOptionsQueryDto {
  @IsUUID() branchId!: string;
}

export class UpdateSubscriptionSettingsDto {
  @IsOptional() @IsBoolean() subscriptionOptional?: boolean;
  @IsOptional() @IsBoolean() requireIdentity?: boolean;
  @IsOptional() @IsBoolean() requireGuardianForMinors?: boolean;
  @IsOptional() @IsBoolean() ptRequiresGymMembership?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(99) ptMinAge?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) ptPlanTypeIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @Length(1, 60, { each: true }) sources?: string[];
  // MEM-ADD-002.
  @IsOptional() @IsIn(['OFF', 'OPTIONAL', 'REQUIRED']) healthProfileMode?: 'OFF' | 'OPTIONAL' | 'REQUIRED';
  // null: suggest no follow-up date.
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) defaultFollowUpDays?: number | null;
  // https only; an empty string clears it.
  @IsOptional() @IsString() @MaxLength(500) @Matches(/^(https:\/\/\S+)?$/, { message: 'helpVideoUrl must start with https://' }) helpVideoUrl?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) trainerCapacity?: number;
  // MEM-ADD-003: how far back a freeze may start, and the default window of the expiring list.
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(60) freezeBackdateMaxDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) expiringWindowDays?: number;
  // MEM-ADD-004: details required when a member is added.
  @IsOptional() @IsBoolean() requirePhoto?: boolean;
  @IsOptional() @IsBoolean() requireGender?: boolean;
  @IsOptional() @IsBoolean() requireBirthDate?: boolean;
  @IsOptional() @IsBoolean() requireEmergencyContact?: boolean;
  // REF-001: invite a friend. On or off, days the friend's one-visit pass lasts, and the inviter's free days
  // when the friend's first paid subscription is sold (0 = no reward).
  @IsOptional() @IsBoolean() inviteFriendEnabled?: boolean;
  // SUB-INVITES-01: up to 90 days, or 720 hours with inviteValidUnit HOURS.
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(720) inviteValidDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(90) referralRewardDays?: number;
  // SUB-INVITES-01: 11. Invitation policy.
  @IsOptional() @IsBoolean() invitePassEnabled?: boolean;
  @IsOptional() @IsIn(['DAYS', 'HOURS']) inviteValidUnit?: 'DAYS' | 'HOURS';
  @IsOptional() @IsBoolean() inviteAnyBranch?: boolean;
  @IsOptional() @IsBoolean() guestInviteLimitEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) guestInviteMax?: number;
  @IsOptional() @IsIn(['CALENDAR_MONTH', 'CALENDAR_YEAR', 'NEVER']) guestInviteReset?: 'CALENDAR_MONTH' | 'CALENDAR_YEAR' | 'NEVER';
  @IsOptional() @IsBoolean() staffInviteLimitEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) staffInviteMax?: number;
  @IsOptional() @IsIn(['DAY', 'WEEK', 'MONTH']) staffInvitePeriod?: 'DAY' | 'WEEK' | 'MONTH';
  @IsOptional() @IsBoolean() staffReinviteBlock?: boolean;
  @IsOptional() @IsIn(['ALLOW', 'WARN', 'BLOCK']) inviteNationalIdPolicy?: 'ALLOW' | 'WARN' | 'BLOCK';
  // SUB-INVITES-02: staff without lead.invite.override may send an override request to the approvals center.
  @IsOptional() @IsBoolean() inviteOverrideRequestsEnabled?: boolean;
  // SUB-POINTS-01: 12. Rewards and points. Points a visit earns, points one free day costs, and the days points
  // last (0 = they never expire).
  @IsOptional() @IsBoolean() pointsEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000) pointsPerVisit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) pointsPerFreeDay?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) pointsExpiryDays?: number;
  // Matched to the owner's picture: renewals earn within the days before the end (0 = any time), reminders add the
  // balance, an inviter earns points.
  @IsOptional() @IsBoolean() pointsRenewalEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(90) pointsRenewalDays?: number;
  @IsOptional() @IsBoolean() pointsReminderEnabled?: boolean;
  @IsOptional() @IsBoolean() pointsInviteEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) pointsPerInvite?: number;
  // MEM-APP-PHOTO: members may change their own photo from the member app.
  @IsOptional() @IsBoolean() memberPhotoSelfService?: boolean;
  // MEM-ADD-005: { fields: { key: HIDDEN|OPTIONAL|REQUIRED }, buttons: { key: SHOWN|HIDDEN }, rules: { key: boolean } }.
  // Keys left out keep their default; the server refuses a key or value it does not know.
  @IsOptional() @IsObject() addMemberLayout?: Record<string, unknown>;
  // SUB-FREEZE-01: the freeze section. 0 turns the count and last-days rules off.
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) freezeDefaultMaxDays?: number;
  @IsOptional() @IsBoolean() freezeMinDaysEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) freezeMinDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(20) freezeMaxCount?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(60) freezeBlockLastDays?: number;
  @IsOptional() @IsIn(['HIDDEN', 'OPTIONAL', 'REQUIRED']) freezeReasonMode?: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) freezeReasons?: string[];
  @IsOptional() @IsBoolean() freezeBackdateReasonRequired?: boolean;
  @IsOptional() @IsBoolean() freezeExhaustedAlert?: boolean;
  // SUB-TRANSFER-01: the transfers-between-members section. 0 turns the remaining-days rule off.
  @IsOptional() @IsBoolean() transferEnabled?: boolean;
  @IsOptional() @IsBoolean() transferOtherBranch?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) transferMinRemainingDays?: number;
  @IsOptional() @IsBoolean() transferBlockDebt?: boolean;
  @IsOptional() @IsBoolean() transferNoRetransfer?: boolean;
  @IsOptional() @IsBoolean() transferQueueAfterActive?: boolean;
  @IsOptional() @IsIn(['HIDDEN', 'OPTIONAL', 'REQUIRED']) transferReasonMode?: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) transferReasons?: string[];
  @IsOptional() @IsBoolean() transferMoveTrainerSessions?: boolean;
  @IsOptional() @IsBoolean() transferMoveGuestPasses?: boolean;
  @IsOptional() @IsBoolean() transferMoveFreeze?: boolean;
  @IsOptional() @IsBoolean() transferMoveServices?: boolean;
  @IsOptional() @IsBoolean() transferKeepTrainer?: boolean;
  @IsOptional() @IsIn(['FIXED', 'PERCENT']) transferFeeType?: 'FIXED' | 'PERCENT';
  // A decimal string like "25000.00"; with PERCENT it must be 100 or less.
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'transferFeeValue must be a decimal string like "25000.00"' }) transferFeeValue?: string;
  @IsOptional() @IsBoolean() transferFeeLocked?: boolean;
  @IsOptional() @IsIn(['RECEIVER', 'GIVER']) transferFeePayer?: 'RECEIVER' | 'GIVER';
  @IsOptional() @IsIn(['ORIGINAL_SELLER', 'TRANSFER_STAFF']) transferFeeCredit?: 'ORIGINAL_SELLER' | 'TRANSFER_STAFF';
  @IsOptional() @IsBoolean() transferFeeInSalesTotal?: boolean;
  @IsOptional() @IsBoolean() transferFeeBySeller?: boolean;
  // SUB-TRANSFER-02: transfers need approval, and an optional first approval before the final one.
  @IsOptional() @IsBoolean() transferApprovalRequired?: boolean;
  @IsOptional() @IsBoolean() transferApprovalFirstStep?: boolean;
  // SUB-CHANGE-01: the upgrade-and-change section. 0 turns the change-count and history-indicator rules off.
  @IsOptional() @IsBoolean() changeUpgradeEnabled?: boolean;
  @IsOptional() @IsBoolean() changeDowngradeEnabled?: boolean;
  @IsOptional() @IsIn(['PAID', 'LIST', 'NONE']) changeCreditMode?: 'PAID' | 'LIST' | 'NONE';
  @IsOptional() @IsIn(['TRANSFER_FEE', 'ORIGINAL_PAID']) changeTransferredCredit?: 'TRANSFER_FEE' | 'ORIGINAL_PAID';
  @IsOptional() @IsIn(['TODAY_FULL', 'KEEP_END']) changeStartMode?: 'TODAY_FULL' | 'KEEP_END';
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'changeFee must be a decimal string like "0.00"' }) changeFee?: string;
  @IsOptional() @IsIn(['FORFEIT', 'MEMBER_BALANCE']) changeDowngradeExcess?: 'FORFEIT' | 'MEMBER_BALANCE';
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) changeMaxCount?: number;
  @IsOptional() @IsBoolean() changeLockEdit?: boolean;
  @IsOptional() @IsBoolean() changeWindowEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) changeUpgradeDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) changeDowngradeDays?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) changeStageTypeIds?: string[];
  @IsOptional() @IsIn(['HIDDEN', 'OPTIONAL', 'REQUIRED']) changeReasonMode?: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) changeReasons?: string[];
  @IsOptional() @IsIn(['ORIGINAL_SELLER', 'CHANGE_STAFF']) changeCommission?: 'ORIGINAL_SELLER' | 'CHANGE_STAFF';
  @IsOptional() @IsBoolean() changeHistoryEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) changeHistoryThreshold?: number;
  // SUB-CANCEL-01: the refunds-and-cancellations section. A percent fee is at most 100 (checked in the service).
  @IsOptional() @IsIn(['FULL', 'UNUSED', 'NONE']) cancelCreditMode?: 'FULL' | 'UNUSED' | 'NONE';
  @IsOptional() @IsIn(['FIXED', 'PERCENT']) cancelFeeType?: 'FIXED' | 'PERCENT';
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'cancelFeeValue must be a decimal string like "0.00"' }) cancelFeeValue?: string;
  @IsOptional() @IsBoolean() cancelWindowEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) cancelWindowDays?: number;
  @IsOptional() @IsBoolean() cancelBlockAfterVisit?: boolean;
  @IsOptional() @IsBoolean() cancelRefundNow?: boolean;
  @IsOptional() @IsIn(['HIDDEN', 'OPTIONAL', 'REQUIRED']) cancelReasonMode?: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) cancelReasons?: string[];
  // SUB-CANCEL-02: cancellations need approval; an optional first approval comes before the final one.
  @IsOptional() @IsBoolean() cancelApprovalRequired?: boolean;
  @IsOptional() @IsBoolean() cancelApprovalFirstStep?: boolean;
  // SUB-START-01: the start-and-first-attendance section. null future days = no limit.
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsInt() @Min(0) @Max(365) startFutureMaxDays?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(31) startPastMaxDays?: number;
  @IsOptional() @IsBoolean() firstVisitStart?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) firstVisitWaitDays?: number;
  @IsOptional() @IsIn(['KEEP_ORIGINAL', 'START_LAST_DAY']) firstVisitLapse?: 'KEEP_ORIGINAL' | 'START_LAST_DAY';
  @IsOptional() @IsBoolean() noShowFollowUp?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(60) noShowDays?: number;
  // SUB-PLANS-01: the package policy section.
  @IsOptional() @IsBoolean() planTypesFirst?: boolean;
  @IsOptional() @IsBoolean() overlapByType?: boolean;
  // PKG-DAYS-01: packages may limit attendance days.
  @IsOptional() @IsBoolean() visitDaysEnabled?: boolean;
  // FIT-PLANS-01: a sale gives the package's templates, and the member app shows the member's plans.
  @IsOptional() @IsBoolean() assignPlanTemplates?: boolean;
  @IsOptional() @IsBoolean() memberAppFitnessPlans?: boolean;
  // SUB-REASONS-01: the reasons for financial changes.
  @IsOptional() @IsIn(['HIDDEN', 'OPTIONAL', 'REQUIRED']) discountReasonMode?: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) discountReasons?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) refundReasons?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) creditNoteReasons?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) saleCancelReasons?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) sellerChangeReasons?: string[];
  @IsOptional() @IsIn(['HIDDEN', 'OPTIONAL', 'REQUIRED']) rescheduleReasonMode?: 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 60, { each: true }) rescheduleReasons?: string[];
  // SUB-RENEW-01: the renewals-and-returning-customers section. 0 returning days turns the returning price off.
  @IsOptional() @IsBoolean() renewAutoTag?: boolean;
  @IsOptional() @IsBoolean() renewDashboardCard?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) returningDays?: number;
  // SUB-INST-01: the instalments-and-debt section. A percent minimum is at most 100 (checked in the service).
  @IsOptional() @IsBoolean() instalmentsEnabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(24) instalmentMaxCount?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) instalmentIntervalDays?: number;
  @IsOptional() @IsIn(['FIXED', 'PERCENT']) instalmentMinFirstType?: 'FIXED' | 'PERCENT';
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'instalmentMinFirstValue must be a decimal string like "0.00"' }) instalmentMinFirstValue?: string;
  @IsOptional() @IsBoolean() instalmentEarlyPay?: boolean;
  @IsOptional() @IsBoolean() instalmentBell?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(60) instalmentRemindDays?: number;
  @IsOptional() @IsBoolean() instalmentOverdueBanner?: boolean;
  // SUB-INST-02: the grace days, then each step for a late instalment with the late days that start it.
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(60) instalmentGraceDays?: number;
  @IsOptional() @IsBoolean() instalmentFollowUp?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) instalmentFollowUpDays?: number;
  @IsOptional() @IsBoolean() instalmentBookingBlock?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(180) instalmentBookingBlockDays?: number;
  @IsOptional() @IsBoolean() instalmentEntryStop?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) instalmentEntryStopDays?: number;
}

// SUB-CHANGE-01: a package's own days for an upgrade or a downgrade after payment, for several packages at once.
// null brings a package back to the settings' days.
export class SetPlanChangeDaysDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true }) planIds!: string[];
  @ValidateIf((_o, v) => v !== null) @Type(() => Number) @IsInt() @Min(0) @Max(3650) upgradeDays!: number | null;
  @ValidateIf((_o, v) => v !== null) @Type(() => Number) @IsInt() @Min(0) @Max(3650) downgradeDays!: number | null;
}
