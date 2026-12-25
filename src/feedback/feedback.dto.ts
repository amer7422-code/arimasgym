import { Transform } from "class-transformer";
import {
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
} from "class-validator";
import { PaginationDto } from "../common/pagination";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_KINDS,
  FEEDBACK_PRIORITIES,
  FEEDBACK_STATUSES,
  NEXT_STATUSES,
  type FeedbackCategory,
  type FeedbackKind,
  type FeedbackPriority,
  type FeedbackStatus,
  type NextStatus,
} from "./feedback.rules";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
// An empty box means "nothing", so a form can clear what it wrote before.
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const given = (_: object, value: unknown) => value !== undefined;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

// CARE-01.

export class CreateFeedbackDto {
  @IsUUID() branchId!: string;
  @IsIn(FEEDBACK_KINDS) kind!: FeedbackKind;
  @IsIn(FEEDBACK_CATEGORIES) category!: FeedbackCategory;
  @ValidateIf(given) @IsIn(FEEDBACK_PRIORITIES) priority?: FeedbackPriority;
  @IsString() @Transform(clean) @Length(5, 2000) details!: string;
  @ValidateIf(filled) @IsUUID() memberId?: string | null;
  // A visitor, when it is not a member. With neither, nobody is named.
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @Length(2, 120)
  contactName?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(30)
  contactPhone?: string | null;
  @ValidateIf(filled) @IsUUID() aboutUserId?: string | null;
  @ValidateIf(filled) @IsUUID() assignedToId?: string | null;
  @ValidateIf(filled) @Matches(DAY) dueOn?: string | null;
}

// The member's own words are never edited; what the club wrote about them is.
export class UpdateFeedbackDto {
  @ValidateIf(given) @IsIn(FEEDBACK_KINDS) kind?: FeedbackKind;
  @ValidateIf(given) @IsIn(FEEDBACK_CATEGORIES) category?: FeedbackCategory;
  @ValidateIf(given) @IsIn(FEEDBACK_PRIORITIES) priority?: FeedbackPriority;
  @ValidateIf(filled) @IsUUID() aboutUserId?: string | null;
  @ValidateIf(filled) @Matches(DAY) dueOn?: string | null;
}

export class AssignFeedbackDto {
  // Null takes it back from whoever has it.
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  assignedToId!: string | null;
}

export class FeedbackNoteDto {
  @IsString() @Transform(clean) @Length(2, 2000) note!: string;
}

export class FeedbackStatusDto {
  @IsIn(NEXT_STATUSES) status!: NextStatus;
  // How it was answered when closing, and why when reopening; the member app shows the answer to the member.
  @IsOptional()
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(2000)
  note?: string | null;
}

export class RateFeedbackDto {
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsOptional()
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export const FEEDBACK_VIEWS = ["open", "mine", "closed", "all"] as const;
export type FeedbackView = (typeof FEEDBACK_VIEWS)[number];

export class ListFeedbackDto extends PaginationDto {
  @IsUUID() branchId!: string;
  // open (the default), mine (open and given to the caller), closed, or all.
  @IsOptional() @IsIn(FEEDBACK_VIEWS) view?: FeedbackView;
  @IsOptional() @IsIn(FEEDBACK_KINDS) kind?: FeedbackKind;
  @IsOptional() @IsIn(FEEDBACK_CATEGORIES) category?: FeedbackCategory;
  @IsOptional() @IsIn(FEEDBACK_PRIORITIES) priority?: FeedbackPriority;
  @IsOptional() @IsIn(FEEDBACK_STATUSES) status?: FeedbackStatus;
  // A staff member, or "none" for the cases nobody has.
  @IsOptional() @Matches(new RegExp(`^(none|${UUID})$`)) assignedTo?: string;
  // "1" keeps only the open ones past their day.
  @IsOptional() @IsIn(["1"]) overdue?: "1";
  // Its number, part of the text, or the person's name, phone or member number.
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) q?: string;
  @IsOptional() @Matches(DAY) from?: string;
  @IsOptional() @Matches(DAY) to?: string;
}

export class FeedbackFiguresDto {
  @IsUUID() branchId!: string;
  // The branch's own days on which the cases were written, both included.
  @Matches(DAY) from!: string;
  @Matches(DAY) to!: string;
}

export class FeedbackBranchDto {
  @IsUUID() branchId!: string;
}

// The member app.
export class MemberFeedbackDto {
  @IsIn(FEEDBACK_KINDS) kind!: FeedbackKind;
  @IsIn(FEEDBACK_CATEGORIES) category!: FeedbackCategory;
  @IsString() @Transform(clean) @Length(5, 2000) details!: string;
}
