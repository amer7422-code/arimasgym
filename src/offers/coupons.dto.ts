import { Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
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
  ValidateIf,
} from "class-validator";
import { MONEY_PATTERN } from "../common/money";
import { COUPON_CODE, COUPON_KINDS, couponCode } from "./coupon.rules";
import type { CouponKind } from "./coupon.rules";

// SMALL-01.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_USES = 1_000_000;
const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;
const asCode = ({ value }: { value: unknown }) =>
  typeof value === "string" ? couponCode(value) : value;

// The whole coupon is written each time, so a field that is left out is empty.
export class SaveCouponDto {
  @Transform(asCode) @Matches(COUPON_CODE) code!: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(2, 120)
  name!: string;
  @IsIn(COUPON_KINDS) kind!: CouponKind;
  @Matches(MONEY_PATTERN) value!: string;
  @ValidateIf(filled) @Matches(/^[A-Z]{3}$/) currency?: string | null;
  @ValidateIf(filled) @Matches(DATE) startsOn?: string | null;
  @ValidateIf(filled) @Matches(DATE) endsOn?: string | null;
  @ValidateIf(filled) @IsInt() @Min(1) @Max(MAX_USES) maxUses?: number | null;
  @ValidateIf(filled)
  @IsInt()
  @Min(1)
  @Max(MAX_USES)
  maxPerMember?: number | null;
  // Empty: every package, and every branch.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  planIds?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  branchIds?: string[];
  @IsOptional() @IsBoolean() combinable?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class CheckCouponDto {
  @Transform(asCode) @IsString() @Length(1, 40) code!: string;
  @IsUUID() branchId!: string;
  @IsUUID() planId!: string;
  // Left out for somebody who is being added now.
  @IsOptional() @IsUUID() memberId?: string;
  // What staff charge before the coupon; left out, the package's own price.
  @IsOptional() @Matches(MONEY_PATTERN) price?: string;
}
