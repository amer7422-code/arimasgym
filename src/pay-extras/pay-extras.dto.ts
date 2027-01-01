import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { MONEY_PATTERN } from "../common/money";
import { MONTH_PATTERN } from "../targets/targets.rules";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
const HOURS = /^\d{1,2}(\.\d{1,2})?$/;
const MONTH = { message: "a month looks like 2027-01" };

export class PayExtraBranchQueryDto {
  @IsUUID() branchId!: string;
}

export class OvertimeMonthQueryDto extends PayExtraBranchQueryDto {
  /** This month when left out. */
  @IsOptional() @Matches(MONTH_PATTERN, MONTH) month?: string;
}

export class MyPayExtrasQueryDto {
  @IsOptional() @Matches(MONTH_PATTERN, MONTH) month?: string;
}

export class ApproveOvertimeDto {
  /** Fewer minutes than were counted, from the end of the shift on; all of them when left out. */
  @IsOptional() @IsInt() @Min(1) @Max(1440) minutes?: number;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class RejectPayExtraDto {
  @IsString() @Transform(clean) @Length(3, 500) note!: string;
}

export class RecordAllowanceDto {
  @IsUUID() branchId!: string;
  @IsUUID() employeeProfileId!: string;
  @IsString() @Transform(clean) @Length(2, 80) name!: string;
  @Matches(MONEY_PATTERN, { message: "amount looks like 1500.00" })
  amount!: string;
  @Matches(MONTH_PATTERN, MONTH) startsMonth!: string;
  /** The last month paid; without one it goes on until it is stopped. */
  @IsOptional() @Matches(MONTH_PATTERN, MONTH) endsMonth?: string;
}

export class ApproveAllowanceDto {
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class StopAllowanceDto {
  /** The last month it is still paid. */
  @Matches(MONTH_PATTERN, MONTH) lastMonth!: string;
}

export class UpdatePayExtraSettingsDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsBoolean() overtimeEnabled?: boolean;
  @IsOptional()
  @Matches(PERCENT, { message: "dayPercent is between 0 and 300" })
  dayPercent?: string;
  @IsOptional()
  @Matches(PERCENT, { message: "nightPercent is between 0 and 300" })
  nightPercent?: string;
  @IsOptional() @IsInt() @Min(0) @Max(1439) nightFromMinute?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1439) nightUntilMinute?: number;
  @IsOptional() @IsInt() @Min(1) @Max(240) minMinutes?: number;
  @IsOptional()
  @Matches(HOURS, { message: "hoursPerDay is between 1 and 24" })
  hoursPerDay?: string;
  @IsOptional() @IsBoolean() withAllowances?: boolean;
  @IsOptional() @IsBoolean() allowancesEnabled?: boolean;
}
