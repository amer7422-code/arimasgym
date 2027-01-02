import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsDefined, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import type { Gender, IdentityDocumentType, LeadStatus, MemberStatus } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';
import { PaginationDto } from '../common/pagination';
import { EMAIL_PATTERN } from '../enrollment/add-member-layout';
import { PHOTO_MAX_LENGTH, PHOTO_PATTERN } from '../enrollment/eligibility';
import { CONTACT_CHANNELS, CONTACT_RESULTS, type ContactChannel, type ContactResult } from '../follow-up/follow-up.rules';

const EMAIL_OR_EMPTY = /^(\s*|[^\s@]+@[^\s@]+\.[^\s@]+)$/;

export const IDENTITY_TYPES: IdentityDocumentType[] = ['NATIONAL_ID', 'PASSPORT', 'RESIDENCE_PERMIT', 'OTHER'];

export class CreateMemberDto {
  @IsString() @Length(2, 120) fullName!: string;
  @IsString() @MaxLength(30) phone!: string;
  @IsUUID() homeBranchId!: string;
  // MEM-ADD-005.
  @IsOptional() @IsString() @MaxLength(254) @Matches(EMAIL_PATTERN, { message: 'email is not a valid address' }) email?: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE']) gender?: Gender;
  @IsOptional() @IsDateString({ strict: true }) birthDate?: string;
  @IsOptional() @IsString() @MaxLength(120) emergencyContactName?: string;
  @IsOptional() @IsString() @MaxLength(30) emergencyContactPhone?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  // MEM-ADD-001: identity document (type and number together) and a guardian for a minor.
  @IsOptional() @IsIn(IDENTITY_TYPES) identityType?: IdentityDocumentType;
  @IsOptional() @IsString() @Length(3, 40) identityNumber?: string;
  @IsOptional() @IsString() @Length(2, 120) guardianName?: string;
  @IsOptional() @IsString() @MaxLength(30) guardianPhone?: string;
  @IsOptional() @IsString() @MaxLength(40) guardianRelation?: string;
  // A required registration rule passed with member.identity.override needs a reason (as in the add-member form).
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
  // MEM-ADD-004: PNG, JPEG or WebP data URL; the screen shrinks the picture first.
  @IsOptional() @IsString() @MaxLength(PHOTO_MAX_LENGTH) @Matches(PHOTO_PATTERN, { message: 'photo must be a PNG, JPEG or WebP image' }) photo?: string;
}

export class UpdateMemberDto {
  @IsOptional() @IsString() @Length(2, 120) fullName?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  // MEM-ADD-005: an empty string clears it.
  @IsOptional() @IsString() @MaxLength(254) @Matches(EMAIL_OR_EMPTY, { message: 'email is not a valid address' }) email?: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE']) gender?: Gender;
  @IsOptional() @IsDateString({ strict: true }) birthDate?: string;
  @IsOptional() @IsString() @MaxLength(120) emergencyContactName?: string;
  @IsOptional() @IsString() @MaxLength(30) emergencyContactPhone?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsIn(['ACTIVE', 'INACTIVE', 'BLOCKED']) status?: MemberStatus;
  @IsOptional() @IsIn(IDENTITY_TYPES) identityType?: IdentityDocumentType;
  @IsOptional() @IsString() @Length(3, 40) identityNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) guardianName?: string;
  @IsOptional() @IsString() @MaxLength(30) guardianPhone?: string;
  @IsOptional() @IsString() @MaxLength(40) guardianRelation?: string;
}

export class TransferMemberDto {
  @IsUUID() homeBranchId!: string;
  // BR-LINK-01: false leaves home-branch subscriptions at the old branch; they move with the member otherwise.
  @IsOptional() @IsBoolean() moveSubscriptions?: boolean;
}

export class SearchMembersDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() branchId?: string;
  // SMALL-01: files closed by a merge stay out of the list, so nobody picks one; the members screen asks for them.
  @IsOptional() @IsIn(['true', 'false']) includeMerged?: 'true' | 'false';
}

// LEADS-02: a staff member, or "none" for the leads that nobody has.
const ASSIGNEE_PATTERN = /^(none|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const LEAD_STATUSES: LeadStatus[] = ['NEW', 'CONTACTED', 'TRIAL', 'CONVERTED', 'LOST'];

export class CreateLeadDto {
  @IsUUID() branchId!: string;
  @IsString() @Length(2, 120) fullName!: string;
  @IsString() @MaxLength(30) phone!: string;
  @IsOptional() @IsString() @MaxLength(60) source?: string;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  // REF-001: invite a friend. The inviting member must be in the caller's branch scope.
  @IsOptional() @IsUUID() referredByMemberId?: string;
  // SUB-INVITES-01: the guest's national ID (optional); invite anyway when the policy warns that it was used before;
  // and, with lead.invite.override, the reason to invite past the guest or staff limits.
  @IsOptional() @IsString() @MaxLength(40) nationalId?: string;
  @IsOptional() @IsBoolean() confirmNationalId?: boolean;
  @IsOptional() @IsString() @MaxLength(500) overrideReason?: string;
  // SUB-INVITES-02: staff recorded that the guest agrees to WhatsApp messages (the pass and the rating link).
  @IsOptional() @IsBoolean() whatsappConsent?: boolean;
  // LEADS-02: who looks after the lead. Another person than the caller needs lead.assign.
  @IsOptional() @IsUUID() assignedToId?: string;
}

// SUB-INVITES-02: an invitation a limit stopped, sent for a manager's approval with the reason.
export class InviteOverrideRequestDto {
  @ValidateNested() @Type(() => CreateLeadDto) invite!: CreateLeadDto;
  @IsString() @Length(3, 500) reason!: string;
}

export class InviteOverrideDecisionDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

// SUB-INVITES-02: the guest's rating of the visit, from the rating page.
export class InviteRatingDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(5) score!: number;
  @IsOptional() @IsString() @MaxLength(500) comment?: string;
}

// REF-001: invitations left for a member, counted in the branch's today.
export class InviteAllowanceQueryDto {
  @IsUUID() branchId!: string;
  @IsUUID() memberId!: string;
}

export class UpdateLeadDto {
  @IsOptional() @IsIn(LEAD_STATUSES.filter((s) => s !== 'CONVERTED')) status?: LeadStatus;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class FollowUpDto {
  // FOLLOW-UP-01: how the contact was made and what came of it. The note can be left out once a result is given.
  @IsOptional() @IsIn(CONTACT_CHANNELS) channel?: ContactChannel;
  @IsOptional() @IsIn(CONTACT_RESULTS) result?: ContactResult;
  @ValidateIf((dto: FollowUpDto) => dto.note !== undefined || !dto.result) @IsString() @Length(1, 2000) note?: string;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
}

export class ConvertLeadDto {
  @IsOptional() @IsUUID() homeBranchId?: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE']) gender?: Gender;
}

export class ListLeadsDto extends PaginationDto {
  @IsOptional() @IsIn(LEAD_STATUSES) status?: LeadStatus;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(['true', 'false']) due?: string;
  // LEADS-01: part of a name or phone.
  @IsOptional() @IsString() @MaxLength(80) search?: string;
  @IsOptional() @Matches(ASSIGNEE_PATTERN, { message: 'assignedTo must be a staff id or none' }) assignedTo?: string;
}

// LEADS-01: one branch at a time, as on the leads screen.
export class LeadBranchQueryDto {
  @IsUUID() branchId!: string;
}

export class LeadBoardQueryDto extends LeadBranchQueryDto {
  @IsOptional() @Matches(ASSIGNEE_PATTERN, { message: 'assignedTo must be a staff id or none' }) assignedTo?: string;
}

export class LeadCalendarQueryDto {
  @IsUUID() branchId!: string;
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be YYYY-MM' }) month!: string;
  @IsOptional() @Matches(ASSIGNEE_PATTERN, { message: 'assignedTo must be a staff id or none' }) assignedTo?: string;
}

export class LeadFunnelQueryDto {
  @IsUUID() branchId!: string;
  @IsString() @MaxLength(10) from!: string;
  @IsString() @MaxLength(10) to!: string;
}

export class ImportLeadsDto {
  @IsUUID() branchId!: string;
  @IsBoolean() dryRun!: boolean;
  // The CSV file's content as text (UTF-8). Columns: LEAD_IMPORT_COLUMNS.
  @IsString() @MaxLength(2_000_000) csv!: string;
  // LEADS-02: who looks after every lead of the file.
  @IsOptional() @IsUUID() assignedToId?: string;
}

// LEADS-02: give open leads of one branch to a staff member, or take them back with null.
export class AssignLeadsDto {
  @IsUUID() branchId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID(undefined, { each: true }) leadIds!: string[];
  @IsDefined() @ValidateIf((dto: AssignLeadsDto) => dto.assignedToId !== null) @IsUUID() assignedToId!: string | null;
}

// SUB-POINTS-01: swap points for free days on the member's current subscription (at most a year at a time).
export class MemberPointsRedeemDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(365) days!: number;
}

// SUB-POINTS-01: add (positive) or take away (negative) points by hand, with the reason.
export class MemberPointsAdjustDto {
  @Type(() => Number) @IsInt() @Min(-100000) @Max(100000) points!: number;
  @IsString() @Length(3, 300) reason!: string;
}

// SUB-POINTS-01: a "points = amount" rate of one currency, for points taken off a sale's price.
export class CreatePointRateDto {
  @Matches(/^[A-Z]{3}$/, { message: 'currency is a three-letter code' }) currency!: string;
  @Matches(MONEY_PATTERN, { message: 'amount is a money amount' }) amount!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(100000) points!: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdatePointRateDto {
  @IsOptional() @Matches(MONEY_PATTERN, { message: 'amount is a money amount' }) amount?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) points?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

// MEM-ADD-004: replace the member's photo.
export class SetMemberPhotoDto {
  @IsString() @MaxLength(PHOTO_MAX_LENGTH) @Matches(PHOTO_PATTERN, { message: 'image must be a PNG, JPEG or WebP image' }) image!: string;
}
