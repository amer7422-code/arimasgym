import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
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
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { BarcodeSymbology, CatalogStatus } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';
import { PaginationDto } from '../common/pagination';
import { IMAGE_CONTENT_TYPES } from './images';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Optional text that may be cleared: '' or null becomes null.
const trimOrNull = ({ value }: { value: unknown }) => {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};
const FACTOR_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;

// ---------- Units ----------

export class UnitListQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeInactive?: boolean;
}

export class CreateUnitDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @Matches(/^[a-z][a-z0-9_-]{0,31}$/)
  code!: string;

  @Transform(trim)
  @Length(1, 60)
  nameAr!: string;

  @Transform(trim)
  @Length(1, 60)
  nameEn!: string;
}

export class UpdateUnitDto {
  @IsOptional()
  @Transform(trim)
  @Length(1, 60)
  nameAr?: string;

  @IsOptional()
  @Transform(trim)
  @Length(1, 60)
  nameEn?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ---------- Categories ----------

export class CategoryListQueryDto {
  @IsUUID()
  branchId!: string;

  @IsOptional()
  @Transform(trim)
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeArchived?: boolean;
}

export class CreateCategoryDto {
  @IsUUID()
  branchId!: string;

  @Transform(trim)
  @Length(1, 80)
  name!: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  sortOrder?: number;
}

export class UpdateCategoryDto {
  @IsOptional()
  @Transform(trim)
  @Length(1, 80)
  name?: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  sortOrder?: number;
}

// ---------- Products ----------

export class ProductUnitOptionDto {
  @IsUUID()
  unitId!: string;

  @IsString()
  @Matches(FACTOR_PATTERN)
  factor!: string;

  @IsBoolean()
  forSale!: boolean;

  @IsBoolean()
  forPurchase!: boolean;
}

export class ProductListQueryDto extends PaginationDto {
  @IsUUID()
  branchId!: string;

  @IsOptional()
  @Transform(trim)
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsEnum(CatalogStatus)
  status?: CatalogStatus;

  // Needs stock.read: LOW = at or under the threshold, OUT = zero, ATTENTION = either.
  @IsOptional()
  @IsIn(['LOW', 'OUT', 'ATTENTION'])
  stock?: 'LOW' | 'OUT' | 'ATTENTION';
}

export class CreateProductDto {
  @IsUUID()
  branchId!: string;

  @Transform(trim)
  @Length(1, 120)
  name!: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_object, value) => value !== null)
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_object, value) => value !== null)
  @MaxLength(64)
  code?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  categoryId?: string | null;

  @IsString()
  @Matches(MONEY_PATTERN)
  price!: string;

  @IsUUID()
  baseUnitId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ProductUnitOptionDto)
  unitOptions?: ProductUnitOptionDto[];

  @IsOptional()
  @IsBoolean()
  showInPos?: boolean;

  @IsOptional()
  @IsBoolean()
  showInStore?: boolean;
}

export class UpdateProductDto {
  @IsOptional()
  @Transform(trim)
  @Length(1, 120)
  name?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_object, value) => value !== null)
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_object, value) => value !== null)
  @MaxLength(64)
  code?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  categoryId?: string | null;

  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN)
  price?: string;

  @IsOptional()
  @IsUUID()
  baseUnitId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ProductUnitOptionDto)
  unitOptions?: ProductUnitOptionDto[];

  @IsOptional()
  @IsBoolean()
  showInPos?: boolean;

  @IsOptional()
  @IsBoolean()
  showInStore?: boolean;
}

// ---------- Barcodes ----------

export class AddBarcodeDto {
  @IsEnum(BarcodeSymbology)
  symbology!: BarcodeSymbology;

  // Required unless `generate` is true. Not trimmed here: QR payloads are kept exactly as entered.
  @IsOptional()
  @IsString()
  @MaxLength(600)
  value?: string;

  // On-demand system generation (EAN-13 only).
  @IsOptional()
  @IsBoolean()
  generate?: boolean;

  // Required to reuse a value that was retired in this branch.
  @IsOptional()
  @Transform(trim)
  @Length(3, 200)
  reuseReason?: string;
}

export class RetireBarcodeDto {
  @IsOptional()
  @Transform(trim)
  @Length(3, 200)
  reason?: string;
}

// ---------- Images ----------

export class AddProductImageDto {
  @IsIn(IMAGE_CONTENT_TYPES)
  contentType!: string;

  @IsString()
  @MaxLength(2_100_000)
  dataBase64!: string;
}

export class ReorderProductImagesDto {
  @IsArray()
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  imageIds!: string[];
}
