import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { MONEY_PATTERN } from "../common/money";
import { MONTH_PATTERN } from "../targets/targets.rules";
import { MAX_SESSIONS } from "./trainer-targets.rules";

// TRN-TARGETS-01.

const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

export class TrainerTargetsQueryDto {
  @IsUUID() branchId!: string;
  // YYYY-MM; the branch's current month when left out.
  @IsOptional() @Matches(MONTH_PATTERN) month?: string;
}

export class TrainerTargetHistoryQueryDto {
  @IsUUID() branchId!: string;
  // Left out: the caller.
  @IsOptional() @IsUUID() trainerId?: string;
  // How many months, this one included.
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(12) months?: number;
}

export class TrainerTargetEntryDto {
  @IsUUID() trainerId!: string;
  // Null takes the target off.
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(MAX_SESSIONS)
  sessions!: number | null;
  // Left out: as it was. Null: sessions only.
  @ValidateIf(filled) @IsInt() @Min(1) @Max(100) renewalPercent?: number | null;
  // Left out: as it was. Null: no bonus.
  @ValidateIf(filled) @IsString() @Matches(MONEY_PATTERN) bonus?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class SetTrainerTargetsDto {
  @IsUUID() branchId!: string;
  @Matches(MONTH_PATTERN) month!: string;
  // Only the ones that change; the rest stay as they are.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((entry: TrainerTargetEntryDto) => entry?.trainerId)
  @ValidateNested({ each: true })
  @Type(() => TrainerTargetEntryDto)
  targets!: TrainerTargetEntryDto[];
}

export class CopyTrainerTargetsDto {
  @IsUUID() branchId!: string;
  @Matches(MONTH_PATTERN) month!: string;
}
