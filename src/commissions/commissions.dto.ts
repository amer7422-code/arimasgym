import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { MONEY_PATTERN } from "../common/money";
import { MONTH_PATTERN } from "../targets/targets.rules";
import { COMMISSION_KINDS, type CommissionKind } from "./commissions.rules";

// COMM-01. Percentages and amounts travel as strings. Null is "nothing here": for a person, the branch's own rate.

/** 0 to 100 with at most two decimals. */
export const PERCENT_PATTERN = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;

export class CommissionsQueryDto {
  @IsUUID() branchId!: string;
  // YYYY-MM; the branch's current month when left out.
  @IsOptional() @Matches(MONTH_PATTERN) month?: string;
}

export class CommissionDetailQueryDto extends CommissionsQueryDto {
  // Left out: the caller's own.
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsIn(COMMISSION_KINDS) kind?: CommissionKind;
}

export class RateValuesDto {
  // For a branch: commissions on or off. For a person: false leaves them out.
  @IsBoolean() active!: boolean;
  @ValidateIf(filled)
  @IsString()
  @Matches(PERCENT_PATTERN)
  subscriptions?: string | null;
  @ValidateIf(filled)
  @IsString()
  @Matches(PERCENT_PATTERN)
  renewals?: string | null;
  @ValidateIf(filled) @IsString() @Matches(PERCENT_PATTERN) shop?:
    string | null;
  @ValidateIf(filled)
  @IsString()
  @Matches(PERCENT_PATTERN)
  services?: string | null;
  @ValidateIf(filled)
  @IsString()
  @Matches(MONEY_PATTERN)
  sessionAmount?: string | null;
}

export class PersonRateDto extends RateValuesDto {
  @IsUUID() userId!: string;
}

export class SetCommissionRatesDto {
  @IsUUID() branchId!: string;
  // The rates hold from this month on, until others are written for a later one.
  @Matches(MONTH_PATTERN) month!: string;
  @IsOptional()
  @ValidateNested()
  @Type(() => RateValuesDto)
  branch?: RateValuesDto;
  // Only the people that change. All blank and active: back to the branch's rates.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique((one: PersonRateDto) => one?.userId)
  @ValidateNested({ each: true })
  @Type(() => PersonRateDto)
  people?: PersonRateDto[];
}
