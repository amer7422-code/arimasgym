import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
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

  @IsString()
  @Matches(QUANTITY_PATTERN)
  quantity!: string;
}

export class SaleDiscountDto {
  @IsIn(['AMOUNT', 'PERCENT'])
  type!: 'AMOUNT' | 'PERCENT';

  @IsString()
  @Matches(MONEY_PATTERN)
  value!: string;
}

export class CreateSaleDto {
  @IsUUID()
  branchId!: string;

  @IsOptional()
  @IsUUID()
  heldOrderId?: string;

  @IsOptional()
  @IsUUID()
  heldOrderClaimToken?: string;

  @IsOptional()
  @IsUUID()
  memberId?: string;

  // Keep the member saved on the recovered held order (heldOrderId) without sending its id. A cashier
  // without member.read never receives that id, so the server takes it from the held order.
  @IsOptional()
  @IsBoolean()
  keepHeldMember?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items!: SaleItemDto[];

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

export class HeldOrderLineDto {
  @IsUUID()
  productId!: string;

  @IsString()
  @Matches(QUANTITY_PATTERN)
  quantity!: string;
}

export class CreateHeldOrderDto {
  @IsUUID()
  id!: string;

  @IsUUID()
  branchId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => HeldOrderLineDto)
  lines!: HeldOrderLineDto[];

  @IsOptional()
  @IsUUID()
  memberId?: string;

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

export class HeldOrderBranchQueryDto {
  @IsUUID()
  branchId!: string;

  @IsOptional()
  @IsUUID()
  claimToken?: string;
}

export class ClaimHeldOrderDto {
  @IsUUID()
  branchId!: string;

  @IsUUID()
  claimToken!: string;
}

export class ConfirmHeldOrderDto extends ClaimHeldOrderDto {}

export class CancelSaleDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 300)
  reason!: string;

  @Equals(true, { message: 'Confirm that the money was actually refunded to the customer' })
  refundConfirmed!: true;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(100)
  refundReference?: string;
}

export const SALE_ATTEMPT_KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

export class ResolveSaleAttemptDto {
  @IsUUID()
  branchId!: string;
}

export class ResolveCashierSaleAttemptDto {
  @IsUUID()
  branchId!: string;

  @IsUUID()
  cashierId!: string;

  @Matches(SALE_ATTEMPT_KEY_PATTERN)
  idempotencyKey!: string;
}

export class SaleListQueryDto extends PaginationDto {
  @IsUUID()
  branchId!: string;

  @IsOptional()
  @IsIn(['COMPLETED', 'CANCELLED'])
  status?: PosSaleStatus;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Matches(DATE_PATTERN)
  from?: string;

  @IsOptional()
  @Matches(DATE_PATTERN)
  to?: string;
}
