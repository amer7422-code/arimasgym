import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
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
import { MONTH_PATTERN } from "../../targets/targets.rules";
import { MAX_CRITERIA, TOP_SCORE } from "./reviews.rules";

// REVIEWS-01.

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

export class ReviewMonthQueryDto {
  @IsUUID() branchId!: string;
  // YYYY-MM; the branch's current month when left out.
  @IsOptional() @Matches(MONTH_PATTERN) month?: string;
}

export class ReviewQueryDto {
  @IsUUID() branchId!: string;
  @Matches(MONTH_PATTERN) month!: string;
  @IsUUID() employeeProfileId!: string;
}

export class ReviewHistoryQueryDto {
  @IsUUID() branchId!: string;
  @IsUUID() employeeProfileId!: string;
  // How many months, this one included.
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(12) months?: number;
}

export class ReviewScoreDto {
  @IsUUID() criterionId!: string;
  @IsInt() @Min(1) @Max(TOP_SCORE) score!: number;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class SaveReviewDto {
  @IsUUID() branchId!: string;
  @Matches(MONTH_PATTERN) month!: string;
  @IsUUID() employeeProfileId!: string;
  // Every score given so far; an item left out has none.
  @IsArray()
  @ArrayMaxSize(MAX_CRITERIA)
  @ArrayUnique((entry: ReviewScoreDto) => entry?.criterionId)
  @ValidateNested({ each: true })
  @Type(() => ReviewScoreDto)
  scores!: ReviewScoreDto[];
  // Left out: what is written stays.
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(1000)
  strengths?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(1000)
  improvements?: string | null;
  // The employee never reads it.
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(1000)
  privateNote?: string | null;
  // True shares it with the employee in the same step.
  @IsOptional() @IsBoolean() share?: boolean;
}

export class AcknowledgeReviewDto {
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(1000)
  reply?: string | null;
}

export class ReviewCriterionDto {
  // Left out for a new item.
  @IsOptional() @IsUUID() id?: string;
  @Transform(clean) @IsString() @IsNotEmpty() @MaxLength(80) nameAr!: string;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(80)
  nameEn?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(200)
  help?: string | null;
}

export class SetReviewCriteriaDto {
  // The whole list, in the order they are scored. An item left out is not asked for any more.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_CRITERIA)
  @ArrayUnique((entry: ReviewCriterionDto) => entry?.nameAr)
  @ValidateNested({ each: true })
  @Type(() => ReviewCriterionDto)
  criteria!: ReviewCriterionDto[];
}
