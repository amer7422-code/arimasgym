import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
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
import {
  MONTH_PATTERN,
  TARGET_COUNTS,
  type TargetCounts,
} from "./targets.rules";

// TARGETS-01.

const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

export class TargetsQueryDto {
  @IsUUID() branchId!: string;
  // YYYY-MM; the branch's current month when left out.
  @IsOptional() @Matches(MONTH_PATTERN) month?: string;
}

export class TargetHistoryQueryDto {
  @IsUUID() branchId!: string;
  // Left out: the branch itself.
  @IsOptional() @IsUUID() sellerId?: string;
  // How many months, this one included.
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(12) months?: number;
}

export class TargetEntryDto {
  // Null is the branch's own target.
  @ValidateIf((_, value) => value !== null) @IsUUID() sellerId!: string | null;
  // Null takes the target off.
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(MONEY_PATTERN)
  amount!: string | null;
  @IsOptional() @IsIn(TARGET_COUNTS) counts?: TargetCounts;
  // Left out: as it was. Null: no bonus. A branch's own target has none.
  @ValidateIf(filled) @IsString() @Matches(MONEY_PATTERN) bonus?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class SetTargetsDto {
  @IsUUID() branchId!: string;
  @Matches(MONTH_PATTERN) month!: string;
  // Only the ones that change; the rest stay as they are.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((entry: TargetEntryDto) => entry?.sellerId ?? "branch")
  @ValidateNested({ each: true })
  @Type(() => TargetEntryDto)
  targets!: TargetEntryDto[];
}

export class CopyTargetsDto {
  @IsUUID() branchId!: string;
  @Matches(MONTH_PATTERN) month!: string;
}
