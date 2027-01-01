import { Transform, Type } from "class-transformer";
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
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { PaginationDto } from "../common/pagination";
import {
  CONTACT_CHANNELS,
  CONTACT_RESULTS,
  MAX_AFTER_DAYS,
  MAX_STEPS,
  SITUATIONS,
  type ContactChannel,
  type ContactResult,
  type Situation,
} from "./follow-up.rules";

// FOLLOW-UP-01.

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---------- Ready texts ----------

export class SaveFollowUpTemplateDto {
  @IsIn(SITUATIONS) situation!: Situation;
  @Transform(clean) @IsString() @Length(2, 120) title!: string;
  // {name}, {first_name}, {staff}, {branch} and {club} are filled in on the screen.
  @Transform(clean) @IsString() @Length(2, 1000) body!: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}

// ---------- Steps ----------

export class FollowUpStepDto {
  @IsInt() @Min(0) @Max(MAX_AFTER_DAYS) afterDays!: number;
  @IsIn(CONTACT_CHANNELS) channel!: ContactChannel;
  @ValidateIf(filled) @IsUUID() templateId?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class SaveFollowUpSequenceDto {
  // Null: every branch.
  @ValidateIf(filled) @IsUUID() branchId?: string | null;
  @Transform(clean) @IsString() @Length(2, 120) name!: string;
  @IsIn(["LEAD", "MEMBER"]) audience!: "LEAD" | "MEMBER";
  // NEW_LEAD starts by itself when a lead is recorded without a follow-up date.
  @IsIn(["MANUAL", "NEW_LEAD"]) starts!: "MANUAL" | "NEW_LEAD";
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_STEPS)
  @ValidateNested({ each: true })
  @Type(() => FollowUpStepDto)
  steps!: FollowUpStepDto[];
}

export class FollowUpSequencesQueryDto {
  // Left out: every sequence, for whoever writes them.
  @IsOptional() @IsUUID() branchId?: string;
}

// ---------- People in the steps ----------

export class FollowUpRunsQueryDto {
  @IsUUID() branchId!: string;
  // One person's runs, the ended ones included. Left out: everybody of the branch who is in steps now.
  @IsOptional() @IsUUID() leadId?: string;
  @IsOptional() @IsUUID() memberId?: string;
}

export class StartFollowUpRunDto {
  @IsUUID() sequenceId!: string;
  // Exactly one of the two.
  @IsOptional() @IsUUID() leadId?: string;
  @IsOptional() @IsUUID() memberId?: string;
  // Who gets a member's follow-ups; the caller when left out. A lead's stay with whoever looks after the lead.
  @IsOptional() @IsUUID() assignedToId?: string;
}

// ---------- Settings ----------

export class FollowUpSettingsQueryDto {
  @IsUUID() branchId!: string;
}

export class SaveFollowUpSettingsDto {
  @IsUUID() branchId!: string;
  @IsInt() @Min(0) @Max(7) graceDays!: number;
  // Null: no goal.
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(100)
  goalPercent!: number | null;
}

// ---------- The log and the reports ----------

export class FollowUpPeriodDto {
  @IsUUID() branchId!: string;
  @Matches(DAY) from!: string;
  @Matches(DAY) to!: string;
}

export class ContactLogQueryDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @Matches(DAY) from!: string;
  @Matches(DAY) to!: string;
  @IsOptional() @IsIn(["LEAD", "MEMBER"]) kind?: "LEAD" | "MEMBER";
  @IsOptional() @IsIn(CONTACT_CHANNELS) channel?: ContactChannel;
  @IsOptional() @IsIn(CONTACT_RESULTS) result?: ContactResult;
  // Another staff member's only with followup.log.view.
  @IsOptional() @IsUUID() staffId?: string;
}
