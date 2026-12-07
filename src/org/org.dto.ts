import { Type } from 'class-transformer';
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
  ValidateNested,
} from 'class-validator';
import type { StaffRole } from '@prisma/client';

const ROLES: StaffRole[] = ['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'];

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
  @IsIn(ROLES) role!: StaffRole;
  @IsOptional() @IsUUID() branchId?: string | null;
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
}

// Only the fields sent are changed. email: null removes the email.
export class UpdateStaffDto {
  @IsOptional() @IsString() @Length(2, 100) fullName?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string | null;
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

// F-54. Capacity is required except for EQUIPMENT; null clears it on update.
const RESOURCE_TYPE_VALUES = ['STUDIO', 'COURT', 'POOL', 'ROOM', 'ZONE', 'EQUIPMENT'] as const;

export class CreateBranchResourceDto {
  @IsString() @Length(2, 80) name!: string;
  @IsIn(RESOURCE_TYPE_VALUES) type!: (typeof RESOURCE_TYPE_VALUES)[number];
  @IsOptional() @IsInt() @Min(1) @Max(500) capacity?: number | null;
  @IsOptional() @IsString() @MaxLength(500) notes?: string | null;
}

export class UpdateBranchResourceDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsIn(RESOURCE_TYPE_VALUES) type?: (typeof RESOURCE_TYPE_VALUES)[number];
  @IsOptional() @IsInt() @Min(1) @Max(500) capacity?: number | null;
  @IsOptional() @IsString() @MaxLength(500) notes?: string | null;
}
