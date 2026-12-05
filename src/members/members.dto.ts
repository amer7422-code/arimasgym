import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import type { Gender, LeadStatus, MemberStatus } from '@prisma/client';
import { PaginationDto } from '../common/pagination';

export class CreateMemberDto {
  @IsString() @Length(2, 120) fullName!: string;
  @IsString() @MaxLength(30) phone!: string;
  @IsUUID() homeBranchId!: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE']) gender?: Gender;
  @IsOptional() @IsDateString({ strict: true }) birthDate?: string;
  @IsOptional() @IsString() @MaxLength(120) emergencyContactName?: string;
  @IsOptional() @IsString() @MaxLength(30) emergencyContactPhone?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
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
}

export class TransferMemberDto {
  @IsUUID() homeBranchId!: string;
}

export class SearchMembersDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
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
}

export class ListLeadsDto extends PaginationDto {
  @IsOptional() @IsIn(LEAD_STATUSES) status?: LeadStatus;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(['true', 'false']) due?: string;
}
