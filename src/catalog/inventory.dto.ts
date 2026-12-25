import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsOptional, IsString, IsUUID, Length, Matches, ValidateIf, ValidateNested } from 'class-validator';
import { StockMovementReason } from '@prisma/client';
import { PaginationDto } from '../common/pagination';

export const QUANTITY_PATTERN = /^\d{1,10}(\.\d{1,3})?$/;
// The cost of one unit, to four decimals: a carton of 12 rarely divides evenly.
export const COST_PATTERN = /^\d{1,10}(\.\d{1,4})?$/;
export const DELTA_PATTERN = /^-?\d{1,10}(\.\d{1,3})?$/;
const trimOrUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class LowStockQueryDto {
  @IsUUID()
  branchId!: string;
}

export class MovementListQueryDto extends PaginationDto {}

export class OpenStockDto {
  @IsString()
  @Matches(QUANTITY_PATTERN)
  quantity!: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @Matches(QUANTITY_PATTERN)
  lowStockThreshold?: string | null;

  @IsOptional()
  @Transform(trimOrUndefined)
  @Length(1, 300)
  note?: string;
}

export class AdjustStockDto {
  // Signed change in base units: positive adds stock, negative removes it.
  @IsString()
  @Matches(DELTA_PATTERN)
  delta!: string;

  @IsEnum(StockMovementReason)
  reason!: StockMovementReason;

  @IsOptional()
  @Transform(trimOrUndefined)
  @Length(1, 300)
  note?: string;
}

export class SetThresholdDto {
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @Matches(QUANTITY_PATTERN)
  lowStockThreshold!: string | null;
}

export class SetCostDto {
  // The cost of one base unit in the product's currency; null forgets it.
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @Matches(COST_PATTERN)
  costPrice!: string | null;
}

export class StockOverviewQueryDto {
  @IsUUID()
  branchId!: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ProductProfitQueryDto {
  @IsUUID()
  branchId!: string;

  @Matches(DAY, { message: 'from must be YYYY-MM-DD' })
  from!: string;

  @Matches(DAY, { message: 'to must be YYYY-MM-DD' })
  to!: string;
}

export class StockCountLineDto {
  @IsUUID()
  productId!: string;

  // What was on the shelf, and the balance the screen showed when it was counted. Goods sold between the two are not
  // counted as missing.
  @IsString()
  @Matches(QUANTITY_PATTERN)
  counted!: string;

  @IsString()
  @Matches(QUANTITY_PATTERN)
  expected!: string;
}

export class StockCountDto {
  @IsUUID()
  branchId!: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @Length(1, 300)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => StockCountLineDto)
  lines!: StockCountLineDto[];
}
