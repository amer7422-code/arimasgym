import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
} from "class-validator";
import { MOST_TEXT } from "./inbox.rules";

// WA-010.

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export const INBOX_VIEWS = ["waiting", "mine", "open", "closed"] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];

export class InboxListQueryDto {
  @IsUUID() branchId!: string;
  // Left out: the ones that wait for an answer.
  @IsOptional() @IsIn(INBOX_VIEWS) view?: InboxView;
  // A name, a phone number or a member number. It looks in every view.
  @IsOptional() @Transform(trimmed) @IsString() @Length(1, 60) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) page?: number;
}

export class InboxThreadQueryDto {
  // Only what is older than this moment.
  @IsOptional() @IsISO8601({ strict: true }) before?: string;
}

export class InboxReplyDto {
  @Transform(trimmed) @IsString() @Length(1, MOST_TEXT) text!: string;
}

export class UpdateConversationDto {
  @IsOptional() @IsIn(["OPEN", "CLOSED"]) status?: "OPEN" | "CLOSED";
  // Null gives it back.
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsUUID()
  assignedToId?: string | null;
  // Only while the contact is neither a member nor a lead, and to a branch where the caller answers messages.
  @IsOptional() @IsUUID() branchId?: string;
}

export class UpdateInboxSettingsDto {
  @IsBoolean() enabled!: boolean;
  @IsInt() @Min(7) @Max(365) retentionDays!: number;
  @IsInt() @Min(5) @Max(1440) replyMinutes!: number;
}
