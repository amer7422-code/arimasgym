import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, Length, Matches, ValidateIf } from 'class-validator';
import { StockMovementReason } from '@prisma/client';
import { PaginationDto } from '../common/pagination';

export const QUANTITY_PATTERN = /^\d{1,10}(\.\d{1,3})?$/;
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
