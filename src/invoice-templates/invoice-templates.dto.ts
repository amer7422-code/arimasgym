import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from "class-validator";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export const INVOICE_PAPERS = ["A4", "RECEIPT"] as const;
export type InvoicePaper = (typeof INVOICE_PAPERS)[number];
export const INVOICE_LANGUAGES = ["SCREEN", "AR", "EN"] as const;
export type InvoiceLanguage = (typeof INVOICE_LANGUAGES)[number];

export class InvoiceTemplateBranchDto {
  @IsUUID() branchId!: string;
}

/** What is left out stays as it is; an empty text clears it. */
export class SaveInvoiceTemplateDto extends InvoiceTemplateBranchDto {
  @IsOptional() @IsIn(INVOICE_PAPERS) paper?: InvoicePaper;
  /** SCREEN prints in the language of whoever prints. */
  @IsOptional() @IsIn(INVOICE_LANGUAGES) language?: InvoiceLanguage;
  /** Printed in place of the club's name. */
  @IsOptional()
  @IsString()
  @Transform(clean)
  @MaxLength(120)
  legalName?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(40) taxNumber?: string;
  @IsOptional()
  @IsString()
  @Transform(clean)
  @MaxLength(40)
  registrationNo?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) footer?: string;
  @IsOptional() @IsBoolean() showLogo?: boolean;
  @IsOptional() @IsBoolean() showAddress?: boolean;
  @IsOptional() @IsBoolean() showPhone?: boolean;
  @IsOptional() @IsBoolean() showMemberPhone?: boolean;
  @IsOptional() @IsBoolean() showDiscount?: boolean;
  @IsOptional() @IsBoolean() showPayments?: boolean;
  @IsOptional() @IsBoolean() showBalance?: boolean;
}
