import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import type { Gender, ServiceKind } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';

const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const IMAGE = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const KINDS: ServiceKind[] = ['SESSION', 'FREEZE_DAYS'];
const GENDERS: Gender[] = ['MALE', 'FEMALE'];

// SRV-01: an organization-wide category. Names are unique case-insensitively.
export class CreateServiceCategoryDto {
  @IsString() @Transform(clean) @Length(2, 60) name!: string;
  @IsOptional() @IsString() @Matches(COLOR) color?: string;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}

export class UpdateServiceCategoryDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 60) name?: string;
  @IsOptional() @IsString() @Matches(COLOR) color?: string;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

// A service. Without branchId it belongs to the whole organization (owner only). Fields the form hides are simply not
// sent; fields the owner made required must be sent (service-layout.ts).
export class CreateServiceDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsString() @Transform(clean) @Length(2, 80) name!: string;
  @IsOptional() @IsIn(KINDS) kind?: ServiceKind;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() categoryId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @Transform(clean) @MaxLength(1000) description?: string | null;
  @IsOptional() @IsInt() @Min(5) @Max(720) slotIntervalMinutes?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(5) @Max(720) sessionMinutes?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(240) bufferMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) capacity?: number;
  // FREEZE_DAYS services only.
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) @Max(365) freezeDays?: number | null;
  @Matches(MONEY_PATTERN, { message: 'price must be a decimal string like "15000.00"' }) price!: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(1_400_000) @Matches(IMAGE, { message: 'image must be a base64 data: URL of a picture' }) image?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(GENDERS) eligibleGender?: Gender | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() bookable?: boolean;
  @IsOptional() @IsBoolean() showInQuickActions?: boolean;
  @IsOptional() @IsBoolean() showInApp?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}

// Only the fields sent change. A service's branch and currency never change.
export class UpdateServiceDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 80) name?: string;
  @IsOptional() @IsIn(KINDS) kind?: ServiceKind;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() categoryId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @Transform(clean) @MaxLength(1000) description?: string | null;
  @IsOptional() @IsInt() @Min(5) @Max(720) slotIntervalMinutes?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(5) @Max(720) sessionMinutes?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(240) bufferMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) capacity?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) @Max(365) freezeDays?: number | null;
  @IsOptional() @Matches(MONEY_PATTERN) price?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(1_400_000) @Matches(IMAGE, { message: 'image must be a base64 data: URL of a picture' }) image?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(GENDERS) eligibleGender?: Gender | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() bookable?: boolean;
  @IsOptional() @IsBoolean() showInQuickActions?: boolean;
  @IsOptional() @IsBoolean() showInApp?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}

export class ServicesQueryDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsIn(['active', 'inactive', 'all']) status?: 'active' | 'inactive' | 'all';
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) search?: string;
}

export class BranchQueryDto {
  @IsUUID() branchId!: string;
}

export class SetServiceBranchPriceDto {
  @Matches(MONEY_PATTERN, { message: 'price must be a decimal string like "15000.00"' }) price!: string;
}

export class PlanServiceInclusionDto {
  @IsUUID() serviceId!: string;
  @IsInt() @Min(1) @Max(999) quantity!: number;
}

// Replaces the package's whole list. Subscriptions already sold keep the balances they were sold with.
export class SetPlanServicesDto {
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => PlanServiceInclusionDto) services!: PlanServiceInclusionDto[];
}

export class RecordServiceUseDto {
  @IsUUID() serviceId!: string;
  @IsUUID() branchId!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(300) note?: string;
}

export class ReverseServiceUseDto {
  @IsString() @Transform(clean) @Length(3, 300) reason!: string;
}

export class UpdateServiceSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  // { fields: { description: 'REQUIRED' }, buttons: { timesPreview: 'HIDDEN' }, rules: { useNoteRequired: true } }
  @IsOptional() @IsObject() formLayout?: Record<string, unknown>;
}
