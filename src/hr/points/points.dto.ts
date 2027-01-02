import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from "class-validator";
import { MONTH_PATTERN } from "../../targets/targets.rules";
import {
  GIVEN_BADGES,
  MOST_GIVEN,
  MOST_PER_SOURCE,
  type GivenBadge,
} from "./points.rules";

// POINTS-01.

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class PointsMonthQueryDto {
  @IsUUID() branchId!: string;
  // YYYY-MM; the branch's current month when left out.
  @IsOptional() @Matches(MONTH_PATTERN) month?: string;
}

export class PointsHistoryQueryDto {
  @IsUUID() branchId!: string;
  // Left out: the caller.
  @IsOptional() @IsUUID() employeeProfileId?: string;
  // How many months, this one included.
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(12) months?: number;
}

export class SavePointRulesDto {
  @IsBoolean() isActive!: boolean;
  @IsInt() @Min(0) @Max(MOST_PER_SOURCE.onTimeDay) onTimeDay!: number;
  @IsInt() @Min(0) @Max(MOST_PER_SOURCE.task) task!: number;
  @IsInt() @Min(0) @Max(MOST_PER_SOURCE.target) target!: number;
  @IsInt() @Min(0) @Max(MOST_PER_SOURCE.review) review!: number;
}

export class GiveAwardDto {
  @IsUUID() branchId!: string;
  @IsUUID() employeeProfileId!: string;
  @IsIn(GIVEN_BADGES) badge!: GivenBadge;
  @IsInt() @Min(0) @Max(MOST_GIVEN) points!: number;
  @Transform(trimmed) @IsString() @Length(3, 300) reason!: string;
}
