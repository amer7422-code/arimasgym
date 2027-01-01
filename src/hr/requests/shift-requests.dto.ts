import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  ValidateIf,
} from "class-validator";
import { PERMIT_KINDS, type PermitKind } from "../permits";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

// SHIFT-SWAP-01.

export class ShiftRequestsQueryDto {
  @IsUUID() branchId!: string;
  // open (the default): waiting for an answer. closed: decided, withdrawn or run out in the last 90 days.
  @IsOptional() @IsIn(["open", "closed"]) view?: "open" | "closed";
}

export class SwapColleaguesQueryDto {
  @IsUUID() shiftId!: string;
}

export class CreateSwapDto {
  // One of the caller's own shifts that has not started.
  @IsUUID() shiftId!: string;
  // An employee who works at the same branch that day.
  @IsUUID() colleagueId!: string;
  // The colleague's shift to take in exchange. Left out, the colleague only covers the caller's shift.
  @ValidateIf(filled) @IsUUID() colleagueShiftId?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  reason?: string | null;
}

export class AnswerSwapDto {
  @IsBoolean() accept!: boolean;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class CreatePermitDto {
  // The shift the permit is in. Another person's shift needs hr.permits.approve, and is then approved at once.
  @IsUUID() shiftId!: string;
  // LATE takes toAt (when they arrive), EARLY takes fromAt (when they leave), OUT takes both.
  @IsIn(PERMIT_KINDS) kind!: PermitKind;
  @ValidateIf(filled) @IsISO8601({ strict: true }) fromAt?: string | null;
  @ValidateIf(filled) @IsISO8601({ strict: true }) toAt?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  reason?: string | null;
}

export class ApproveShiftRequestDto {
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

// A refusal always says why.
export class RejectShiftRequestDto {
  @IsString() @Transform(clean) @Length(3, 300) note!: string;
}
