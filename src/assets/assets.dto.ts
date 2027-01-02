import { PaymentMethod } from "@prisma/client";
import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsEnum,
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

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export const ASSET_SOURCES = ["EXPENSE", "OWNED", "IN_BOOKS"] as const;
export type AssetSource = (typeof ASSET_SOURCES)[number];
export const ASSET_STATES = [
  "IN_USE",
  "MAINTENANCE",
  "DISPOSED",
  "REMOVED",
] as const;
export type AssetState = (typeof ASSET_STATES)[number];
export const DISPOSAL_KINDS = ["SOLD", "SCRAPPED"] as const;
export type DisposalKind = (typeof DISPOSAL_KINDS)[number];

export const ASSET_EXPENSE_USES = ["ASSET", "MAINTENANCE"] as const;
export type AssetExpenseUse = (typeof ASSET_EXPENSE_USES)[number];

export class AssetBranchDto {
  @IsUUID() branchId!: string;
}

export class ListAssetsDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(ASSET_STATES) state?: AssetState;
  @IsOptional() @IsUUID() categoryId?: string;
  /** A number, a name, a serial number or a place. */
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class AssetExpensesDto extends AssetBranchDto {
  /** ASSET (the default) lists what can still become an asset; MAINTENANCE any approved expense. */
  @IsOptional() @IsIn(ASSET_EXPENSE_USES) use?: AssetExpenseUse;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class AddAssetDto extends AssetBranchDto {
  /** EXPENSE takes the cost out of a recorded expense; OWNED was the club's before; IN_BOOKS already stands in a journal. */
  @IsIn(ASSET_SOURCES) source!: AssetSource;
  @IsOptional() @IsUUID() expenseId?: string;
  @IsString() @Transform(clean) @Length(2, 120) name!: string;
  @IsUUID() categoryId!: string;
  @IsOptional() @IsInt() @Min(1) @Max(10_000) quantity?: number;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) serialNo?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(120) location?: string;
  @IsOptional() @IsUUID() supplierId?: string;
  /** For all of them together. */
  @Matches(MONEY_PATTERN, { message: "cost looks like 1500.00" }) cost!: string;
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "residual looks like 1500.00" })
  residual?: string;
  /** What it had lost before today; not for an expense. */
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "openingDepreciation looks like 1500.00" })
  openingDepreciation?: string;
  @Matches(DAY, { message: "acquiredOn must be YYYY-MM-DD" })
  acquiredOn!: string;
  @IsOptional()
  @Matches(DAY, { message: "inUseFrom must be YYYY-MM-DD" })
  inUseFrom?: string;
  /** Left out, the years of its kind; while neither is known it loses nothing. */
  @IsOptional() @IsInt() @Min(1) @Max(600) lifeMonths?: number;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

/** Null clears a field. The life and the residual value count from the next month on. */
export class UpdateAssetDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 120) name?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsInt() @Min(1) @Max(10_000) quantity?: number;
  @IsOptional()
  @IsString()
  @Transform(clean)
  @MaxLength(80)
  serialNo?: string | null;
  @IsOptional()
  @IsString()
  @Transform(clean)
  @MaxLength(120)
  location?: string | null;
  @IsOptional() @IsUUID() supplierId?: string | null;
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "residual looks like 1500.00" })
  residual?: string;
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  lifeMonths?: number | null;
  @IsOptional()
  @IsString()
  @Transform(clean)
  @MaxLength(500)
  note?: string | null;
}

export class AssetReasonDto {
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}

export class AddMaintenanceDto {
  @Matches(DAY, { message: "startsOn must be YYYY-MM-DD" }) startsOn!: string;
  /** Left out while it is still being repaired. */
  @IsOptional()
  @Matches(DAY, { message: "endedOn must be YYYY-MM-DD" })
  endedOn?: string;
  @IsOptional()
  @Matches(DAY, { message: "nextOn must be YYYY-MM-DD" })
  nextOn?: string;
  @IsString() @Transform(clean) @Length(3, 500) note!: string;
  @IsOptional() @IsUUID() expenseId?: string;
}

/** It came back from the workshop, or its next day changed. */
export class UpdateMaintenanceDto {
  @IsOptional()
  @Matches(DAY, { message: "endedOn must be YYYY-MM-DD" })
  endedOn?: string;
  @IsOptional()
  @Matches(DAY, { message: "nextOn must be YYYY-MM-DD" })
  nextOn?: string | null;
  @IsOptional() @IsUUID() expenseId?: string | null;
}

export class DisposeAssetDto {
  @IsIn(DISPOSAL_KINDS) kind!: DisposalKind;
  @Matches(DAY, { message: "disposedOn must be YYYY-MM-DD" })
  disposedOn!: string;
  /** What it was sold for; only for SOLD. */
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "amount looks like 1500.00" })
  amount?: string;
  @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(120) payer?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) reference?: string;
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}

/** The month and the total the reader saw; anything else is refused, so nobody posts what they did not read. */
export class PostDepreciationDto extends AssetBranchDto {
  @Matches(MONTH, { message: "month must be YYYY-MM" }) month!: string;
  @Matches(/^\d{1,12}\.\d{2}$/, { message: "total looks like 1500.00" })
  total!: string;
}

export class CreateAssetCategoryDto {
  @IsString() @Transform(clean) @Length(2, 80) nameAr!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) nameEn?: string;
  @IsOptional() @IsInt() @Min(1) @Max(600) lifeMonths?: number;
}

export class UpdateAssetCategoryDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 80) nameAr?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) nameEn?: string;
  /** For the assets added from now on; the ones already here keep theirs. Null: not known. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  lifeMonths?: number | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateFinanceSettingsDto extends AssetBranchDto {
  /** An expense below this stays an expense. */
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "assetMinCost looks like 1500.00" })
  assetMinCost?: string;
  /** From this share of a budget on, it is called nearly spent. */
  @IsOptional() @IsInt() @Min(1) @Max(100) budgetWarnPercent?: number;
}
