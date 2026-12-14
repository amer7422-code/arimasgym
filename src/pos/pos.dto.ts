import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import type { PaymentMethod, PosSaleStatus } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';
import { PaginationDto } from '../common/pagination';
import { QUANTITY_PATTERN } from '../catalog/inventory.dto';

const METHODS: PaymentMethod[] = ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_WALLET'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const trimOrUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class SaleItemDto {
  @IsUUID()
  productId!: string;

  // Base units, up to 3 decimals (e.g. "2", "0.5").
  @IsString()
  @Matches(QUANTITY_PATTERN)
  quantity!: string;
}

export class SaleDiscountDto {
  @IsIn(['AMOUNT', 'PERCENT'])
  type!: 'AMOUNT' | 'PERCENT';

  // AMOUNT: money with 2 decimals; PERCENT: 0-100 with 2 decimals. Range is checked by the sale rules.
  @IsString()
  @Matches(MONEY_PATTERN)
  value!: string;
}

export class CreateSaleDto {
  @IsUUID()
  branchId!: string;

  // Omit for a walk-in customer.
  @IsOptional()
  @IsUUID()
  memberId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items!: SaleItemDto[];

  // Needs pos.discount in the branch.
  @IsOptional()
  @ValidateNested()
  @Type(() => SaleDiscountDto)
  discount?: SaleDiscountDto;

  @IsIn(METHODS)
  method!: PaymentMethod;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(100)
  reference?: string;
}

// Same shape as the Idempotency-Key header the sale was sent with.
export const SALE_ATTEMPT_KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

// The cashier settles one of their own sale attempts.
export class ResolveSaleAttemptDto {
  @IsUUID()
  branchId!: string;
}

// A manager (pos.cancel in the branch) settles a cashier's attempt, for example when the cashier lost access.
export class ResolveCashierSaleAttemptDto {
  @IsUUID()
  branchId!: string;

  @IsUUID()
  cashierId!: string;

  @Matches(SALE_ATTEMPT_KEY_PATTERN)
  idempotencyKey!: string;
}

export class CancelSaleDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 300)
  reason!: string;

  // The money was actually given back (cash from the drawer, or a card / bank / wallet refund done
  // outside the system). The system records the refund; it does not send money.
  @Equals(true, { message: 'Confirm that the money was actually refunded to the customer' })
  refundConfirmed!: true;

  // Reference of the external card, bank or wallet refund, when there is one.
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(100)
  refundReference?: string;
}

export class SaleListQueryDto extends PaginationDto {
  @IsUUID()
  branchId!: string;

  @IsOptional()
  @IsIn(['COMPLETED', 'CANCELLED'])
  status?: PosSaleStatus;

  // Invoice number, receipt number, or member name / number / phone.
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(100)
  q?: string;

  // Calendar dates in the branch time zone, inclusive.
  @IsOptional()
  @Matches(DATE_PATTERN)
  from?: string;

  @IsOptional()
  @Matches(DATE_PATTERN)
  to?: string;
}
