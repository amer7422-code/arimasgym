import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { CONTACT_RESULTS, type ContactResult } from '../follow-up/follow-up.rules';

// MEM-ADD-002: member follow-ups and the sport and health profile.

export const FOLLOW_UP_CHANNELS = ['CALL', 'WHATSAPP', 'VISIT', 'OTHER'] as const;
export type FollowUpChannel = (typeof FOLLOW_UP_CHANNELS)[number];
export const HEALTH_GOALS = ['LOSE_WEIGHT', 'BUILD_MUSCLE', 'FITNESS', 'ENDURANCE', 'REHAB', 'OTHER'] as const;
export const FITNESS_LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export const TIMES_OF_DAY = ['MORNING', 'AFTERNOON', 'EVENING'] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

export class CreateFollowUpDto {
  @IsDateString({ strict: true }) dueAt!: string;
  @IsIn(FOLLOW_UP_CHANNELS) channel!: FollowUpChannel;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsUUID() assignedToId?: string;
}

export class UpdateFollowUpDto {
  // DONE or CANCELLED closes it; OPEN reopens a closed one.
  @IsOptional() @IsIn(['OPEN', 'DONE', 'CANCELLED']) status?: 'OPEN' | 'DONE' | 'CANCELLED';
  @IsOptional() @IsString() @MaxLength(500) outcome?: string;
  @IsOptional() @IsDateString({ strict: true }) dueAt?: string;
  @IsOptional() @IsIn(FOLLOW_UP_CHANNELS) channel?: FollowUpChannel;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  // null unassigns.
  @IsOptional() @IsUUID() assignedToId?: string | null;
  // FOLLOW-UP-01: what came of it, and when to contact the member again. Without a date, the next of the member's steps
  // opens, if there is one.
  @IsOptional() @IsIn(CONTACT_RESULTS) result?: ContactResult;
  @IsOptional() @IsDateString({ strict: true }) nextDueAt?: string;
}

// FOLLOW-UP-01: a contact that nobody had planned, written down after it was made.
export class RecordContactDto {
  @IsIn(FOLLOW_UP_CHANNELS) channel!: FollowUpChannel;
  @IsOptional() @IsIn(CONTACT_RESULTS) result?: ContactResult;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsDateString({ strict: true }) nextDueAt?: string;
}

export class ListFollowUpsDto {
  @IsUUID() branchId!: string;
  // overdue: open and due before today; today: open and due today in the branch time zone; upcoming: open and later.
  @IsOptional() @IsIn(['overdue', 'today', 'upcoming', 'open', 'closed']) view?: 'overdue' | 'today' | 'upcoming' | 'open' | 'closed';
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() mine?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) page?: number;
}

// Every field may be sent as null to clear it. Text answers: write "لا يوجد" (none) rather than leaving
// them empty, so the answer counts as given.
export class HealthProfileDto {
  @IsOptional() @IsIn(HEALTH_GOALS) goal?: string | null;
  @IsOptional() @IsIn(FITNESS_LEVELS) fitnessLevel?: string | null;
  @IsOptional() @IsIn(TIMES_OF_DAY) preferredTime?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(7) daysPerWeek?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(50) @Max(260) heightCm?: number | null;
  @IsOptional() @Matches(/^\d{2,3}(\.\d)?$/, { message: 'weightKg must look like 72.5' }) weightKg?: string | null;
  @IsOptional() @IsString() @MaxLength(500) injuries?: string | null;
  @IsOptional() @IsString() @MaxLength(500) medicalConditions?: string | null;
  @IsOptional() @IsString() @MaxLength(500) medications?: string | null;
  @IsOptional() @IsString() @MaxLength(500) allergies?: string | null;
  @IsOptional() @IsBoolean() doctorClearance?: boolean | null;
}
