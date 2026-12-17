import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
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
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { Gender, StaffClassification, StaffRole } from '@prisma/client';
import { PHOTO_MAX_LENGTH, PHOTO_PATTERN } from '../enrollment/eligibility';
import { STAFF_HOME_PAGES, type StaffHomePage } from './staff-home-pages';

const ROLES: StaffRole[] = ['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'];
const GENDERS: Gender[] = ['MALE', 'FEMALE'];
export const STAFF_CLASSIFICATIONS: StaffClassification[] = ['TRAINER', 'SALES', 'ADMIN', 'TEAM_LEAD', 'OTHER'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CreateBranchDto {
  @Matches(/^[A-Z0-9]{2,10}$/, { message: 'code must be 2-10 upper-case letters or digits' })
  code!: string;

  @IsString() @Length(2, 100) name!: string;
  @IsOptional() @IsString() @MaxLength(64) timezone?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
}

// Currency and time zone are fixed after creation: changing them would
// reinterpret every amount and date already recorded for the branch.
export class UpdateBranchDto {
  @IsOptional() @IsString() @Length(2, 100) name?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AssignmentDto {
  // For a custom role, the role's base role (SEC-RBAC-01 §4.3).
  @IsIn(ROLES) role!: StaffRole;
  @IsOptional() @IsUUID() branchId?: string | null;
  // A custom role (not deleted). Its base role must equal `role`.
  @IsOptional() @IsUUID() customRoleId?: string | null;
}

// HR-STAFF-02: the HR part of the add-staff screen. The account's employee profile, first employment period and
// primary placement are created in the same save. branchId defaults to the first branch the account is given.
export class NewStaffEmployeeDto {
  @Transform(clean) @IsString() @Length(2, 120) title!: string;
  @Matches(DATE_ONLY, { message: 'startsOn must use YYYY-MM-DD' }) startsOn!: string;
  @IsOptional() @IsUUID() branchId?: string;
}

export class CreateStaffDto {
  @IsString() @Length(2, 100) fullName!: string;
  @IsString() @MaxLength(30) phone!: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsString() @MinLength(12) @MaxLength(200) password!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AssignmentDto)
  assignments!: AssignmentDto[];

  // HR-STAFF-02, all optional.
  @IsOptional() @IsIn(GENDERS) gender?: Gender;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsIn(STAFF_CLASSIFICATIONS, { each: true }) classifications?: StaffClassification[];
  @IsOptional() @IsIn([...STAFF_HOME_PAGES]) defaultHomePage?: StaffHomePage;
  @IsOptional() @IsString() @MaxLength(PHOTO_MAX_LENGTH) @Matches(PHOTO_PATTERN, { message: 'photo must be a PNG, JPEG or WebP image' }) photo?: string;
  @IsOptional() @ValidateNested() @Type(() => NewStaffEmployeeDto) employee?: NewStaffEmployeeDto;
  @IsOptional() @IsUUID() teamId?: string;
}

// Only the fields sent are changed. email: null removes the email; gender and defaultHomePage: null clear them.
// classifications replaces the whole list; it cannot be sent to PATCH /staff/me.
export class UpdateStaffDto {
  @IsOptional() @IsString() @Length(2, 100) fullName?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string | null;
  @ValidateIf((_o, value) => value !== undefined && value !== null) @IsIn(GENDERS) gender?: Gender | null;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsIn(STAFF_CLASSIFICATIONS, { each: true }) classifications?: StaffClassification[];
  @ValidateIf((_o, value) => value !== undefined && value !== null) @IsIn([...STAFF_HOME_PAGES]) defaultHomePage?: StaffHomePage | null;
}

export class SetStaffPhotoDto {
  @IsString() @MaxLength(PHOTO_MAX_LENGTH) @Matches(PHOTO_PATTERN, { message: 'image must be a PNG, JPEG or WebP image' }) image!: string;
}

// The access a role would give in a branch, for the add-staff screen's preview. No branchId: every branch (owner).
export class RoleAccessQueryDto {
  @IsIn(ROLES) role!: StaffRole;
  @IsOptional() @IsUUID() customRoleId?: string;
  @IsOptional() @IsUUID() branchId?: string;
}

export class ResetStaffPasswordDto {
  @IsString() @MinLength(12) @MaxLength(200) password!: string;
}

export class SetAssignmentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AssignmentDto)
  assignments!: AssignmentDto[];
}

// F-52. Times are branch-local HH:MM; "24:00" only as a closing time.
export class OpeningIntervalDto {
  @IsInt() @Min(0) @Max(6) weekday!: number;
  @IsString() @Matches(/^\d{2}:\d{2}$/) opens!: string;
  @IsString() @Matches(/^\d{2}:\d{2}$/) closes!: string;
}

export class SetBranchHoursDto {
  @IsArray()
  @ArrayMaxSize(42)
  @ValidateNested({ each: true })
  @Type(() => OpeningIntervalDto)
  intervals!: OpeningIntervalDto[];
}

export class CreateBranchClosureDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) startsOn!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) endsOn!: string;
  @IsString() @Length(1, 200) reason!: string;
}
