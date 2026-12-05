import { IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import type { PaymentMethod } from '@prisma/client';
import { MONEY_PATTERN } from '../common/money';
import { PaginationDto } from '../common/pagination';

const METHODS: PaymentMethod[] = ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_WALLET'];

export class OpenCashSessionDto {
  @IsUUID() branchId!: string;
  @Matches(MONEY_PATTERN) openingFloat!: string;
}

export class CloseCashSessionDto {
  @Matches(MONEY_PATTERN) countedCash!: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class CollectPaymentDto {
  @IsUUID() memberId!: string;
  @IsUUID() branchId!: string;
  @Matches(MONEY_PATTERN) amount!: string;
  @IsIn(METHODS) method!: PaymentMethod;
  @IsOptional() @IsUUID() subscriptionId?: string;
  @IsOptional() @IsUUID() invoiceId?: string;
  @IsOptional() @IsString() @MaxLength(100) reference?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class RefundDto {
  // Defaults to the whole refundable remainder.
  @IsOptional() @Matches(MONEY_PATTERN) amount?: string;
  @IsString() @Length(2, 500) reason!: string;
}

export class ListPaymentsDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() memberId?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
}

export class ListCashSessionsDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(['true', 'false']) open?: string;
}
