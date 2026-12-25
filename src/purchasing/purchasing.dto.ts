import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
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
  ValidateNested,
} from "class-validator";
import { QUANTITY_PATTERN } from "../catalog/inventory.dto";
import { MONEY_PATTERN } from "../common/money";
import { PaginationDto } from "../common/pagination";
import { EXPENSE_METHODS, type ExpenseMethod } from "../finance/expenses.dto";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// INV-01.
export const PURCHASE_STATUSES = ["RECEIVED", "CANCELLED"] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
export const TRANSFER_STATUSES = ["SENT", "RECEIVED", "CANCELLED"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

// ---------- Suppliers ----------

export class CreateSupplierDto {
  @IsString() @Transform(clean) @Length(2, 120) name!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class UpdateSupplierDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 120) name?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

// ---------- Purchases ----------

export class ListPurchasesDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsIn(PURCHASE_STATUSES) status?: PurchaseStatus;
  // '1' keeps only the purchases with something still to pay.
  @IsOptional() @IsIn(["1"]) owed?: "1";
  // Purchase number, supplier's name or the number on their invoice.
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class PurchaseLineDto {
  @IsUUID() productId!: string;
  // The product's own unit, or one of its units that are bought in.
  @IsUUID() unitId!: string;
  @Matches(QUANTITY_PATTERN) quantity!: string;
  // The price of one of that unit, in the branch's currency. 0 for goods given free.
  @Matches(MONEY_PATTERN, { message: "unitCost looks like 1500.00" })
  unitCost!: string;
  // For a product whose stock is not tracked yet: how many are already on the shelf.
  @IsOptional() @Matches(QUANTITY_PATTERN) openingQuantity?: string;
}

export class RecordPurchaseDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional()
  @IsString()
  @Transform(clean)
  @MaxLength(80)
  supplierInvoiceNo?: string;
  @Matches(DAY, { message: "purchasedOn must be YYYY-MM-DD" })
  purchasedOn!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineDto)
  lines!: PurchaseLineDto[];
}

export class CancelPurchaseDto {
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}

export class PayPurchaseDto {
  @Matches(MONEY_PATTERN, { message: "amount looks like 1500.00" })
  amount!: string;
  @IsIn(EXPENSE_METHODS) method!: ExpenseMethod;
  @Matches(DAY, { message: "spentOn must be YYYY-MM-DD" }) spentOn!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) reference?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

// ---------- Transfers between branches ----------

export class TransferBranchDto {
  @IsUUID() branchId!: string;
}

export class ListTransfersDto extends PaginationDto {
  // Transfers this branch sent or is to receive.
  @IsUUID() branchId!: string;
  @IsOptional() @IsIn(TRANSFER_STATUSES) status?: TransferStatus;
}

export class TransferLineDto {
  @IsUUID() productId!: string;
  // In the product's own unit.
  @Matches(QUANTITY_PATTERN) quantity!: string;
}

export class SendTransferDto {
  @IsUUID() fromBranchId!: string;
  @IsUUID() toBranchId!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TransferLineDto)
  lines!: TransferLineDto[];
}

export class ReceiveTransferLineDto {
  @IsInt() @Min(1) @Max(100) lineNo!: number;
  // The receiving branch's own product; each branch keeps its own product list.
  @IsUUID() toProductId!: string;
  @IsOptional() @Matches(QUANTITY_PATTERN) openingQuantity?: string;
}

export class ReceiveTransferDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ReceiveTransferLineDto)
  lines!: ReceiveTransferLineDto[];
}

export class CancelTransferDto {
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}
