import { Transform } from "class-transformer";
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
  MaxLength,
  Min,
} from "class-validator";
import { MONEY_PATTERN } from "../common/money";
import { PaginationDto } from "../common/pagination";
import { MONTH_PATTERN } from "../targets/targets.rules";
import {
  ADVANCE_METHODS,
  ADVANCE_STATUSES,
  type AdvanceMethod,
  type AdvanceStatus,
} from "./advances.rules";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const PERCENT = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

export class ListAdvancesDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsOptional()
  @Matches(MONTH_PATTERN, { message: "month must be YYYY-MM" })
  month?: string;
  @IsOptional() @IsIn(ADVANCE_STATUSES) status?: AdvanceStatus;
  // The employee's name.
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class AdvanceBranchQueryDto {
  @IsUUID() branchId!: string;
}

export class AskAdvanceDto {
  @Matches(MONEY_PATTERN, { message: "amount looks like 1500.00" })
  amount!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) reason?: string;
}

export class RecordAdvanceDto extends AskAdvanceDto {
  @IsUUID() branchId!: string;
  @IsUUID() employeeProfileId!: string;
}

export class ApproveAdvanceDto {
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class RejectAdvanceDto {
  @IsString() @Transform(clean) @Length(3, 500) note!: string;
}

export class PayAdvanceDto {
  @IsIn(ADVANCE_METHODS) method!: AdvanceMethod;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) reference?: string;
}

export class ReturnAdvanceDto {
  @IsIn(ADVANCE_METHODS) method!: AdvanceMethod;
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}

export class UpdateAdvanceSettingsDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  // Of the month's base pay, over all the advances of the month.
  @IsOptional()
  @Matches(PERCENT, { message: "maxPercent is between 0 and 100" })
  maxPercent?: string;
  @IsOptional() @IsInt() @Min(1) @Max(31) maxPerMonth?: number;
  @IsOptional() @IsInt() @Min(1) @Max(31) fromDay?: number;
  @IsOptional() @IsInt() @Min(1) @Max(31) untilDay?: number;
  @IsOptional() @IsBoolean() staffMayAsk?: boolean;
  @IsOptional() @IsBoolean() reasonRequired?: boolean;
  @IsOptional() @IsBoolean() referenceRequired?: boolean;
}
