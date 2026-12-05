import { IsOptional, IsUUID, Length, Matches, IsString } from 'class-validator';
import { PaginationDto } from '../common/pagination';

export class ListInvoicesDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() memberId?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
}

export class AllocatePaymentDto {
  // Omit to apply the payment FIFO to open invoices visible to the operator.
  @IsOptional() @IsUUID() invoiceId?: string;
}

export class CreditNoteDto {
  @IsString() @Length(2, 500) reason!: string;
}
