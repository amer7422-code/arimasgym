import { IsDateString, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import type { Gender, IdentityDocumentType, LeadStatus, MemberStatus } from '@prisma/client';
import { PaginationDto } from '../common/pagination';

export const IDENTITY_TYPES: IdentityDocumentType[] = ['NATIONAL_ID', 'PASSPORT', 'RESIDENCE_PERMIT', 'OTHER'];

export class CreateMemberDto {
  @IsString() @Length(2, 120) fullName!: string;
  @IsString() @MaxLength(30) phone!: string;
  @IsUUID() homeBranchId!: string;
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
  // Identity requirement override is owner-controlled, reasoned and audited.
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
}

export class UpdateMemberDto {
  @IsOptional() @IsString() @Length(2, 120) fullName?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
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
}

export class SearchMembersDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() branchId?: string;
}

const LEAD_STATUSES: LeadStatus[] = ['NEW', 'CONTACTED', 'TRIAL', 'CONVERTED', 'LOST'];

export class CreateLeadDto {
  @IsUUID() branchId!: string;
  @IsString() @Length(2, 120) fullName!: string;
  @IsString() @MaxLength(30) phone!: string;
  @IsOptional() @IsString() @MaxLength(60) source?: string;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateLeadDto {
  @IsOptional() @IsIn(LEAD_STATUSES.filter((s) => s !== 'CONVERTED')) status?: LeadStatus;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class FollowUpDto {
  @IsString() @Length(1, 2000) note!: string;
  @IsOptional() @IsDateString() nextFollowUpAt?: string;
}

export class ConvertLeadDto {
  @IsOptional() @IsUUID() homeBranchId?: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE']) gender?: Gender;
  @IsOptional() @IsDateString({ strict: true }) birthDate?: string;
  @IsOptional() @IsIn(IDENTITY_TYPES) identityType?: IdentityDocumentType;
  @IsOptional() @IsString() @Length(3, 40) identityNumber?: string;
  @IsOptional() @IsString() @Length(2, 120) guardianName?: string;
  @IsOptional() @IsString() @MaxLength(30) guardianPhone?: string;
  @IsOptional() @IsString() @MaxLength(40) guardianRelation?: string;
  @IsOptional() @IsString() @Length(3, 500) overrideReason?: string;
}

export class ListLeadsDto extends PaginationDto {
  @IsOptional() @IsIn(LEAD_STATUSES) status?: LeadStatus;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(['true', 'false']) due?: string;
}
