import { PaymentMethod } from "@prisma/client";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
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
  ValidateNested,
} from "class-validator";
import { MONEY_PATTERN } from "../common/money";
import { PaginationDto } from "../common/pagination";
import { MAX_JOURNAL_LINES } from "./accounting.rules";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;

export const ACCOUNT_TYPES = [
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "REVENUE",
  "EXPENSE",
] as const;
export const JOURNAL_KINDS = ["GENERAL", "OPENING"] as const;
export const JOURNAL_STATUSES = [
  "PENDING",
  "POSTED",
  "REJECTED",
  "CANCELLED",
  "REVERSED",
] as const;
export type JournalStatus = (typeof JOURNAL_STATUSES)[number];
export const INCOME_STATUSES = ["POSTED", "REVERSED"] as const;
export type IncomeStatus = (typeof INCOME_STATUSES)[number];

/** Without a branch: every branch where the reader may read the accounts. */
export class AccountingScopeDto {
  @IsOptional() @IsUUID() branchId?: string;
}

export class AccountingBranchDto {
  @IsUUID() branchId!: string;
}

/** Both days count. */
export class StatementQueryDto extends AccountingScopeDto {
  @Matches(DAY, { message: "from must be YYYY-MM-DD" }) from!: string;
  @Matches(DAY, { message: "to must be YYYY-MM-DD" }) to!: string;
}

export class BalanceSheetQueryDto extends AccountingScopeDto {
  @Matches(DAY, { message: "asOf must be YYYY-MM-DD" }) asOf!: string;
}

export class ListEntriesDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional()
  @Matches(DAY, { message: "from must be YYYY-MM-DD" })
  from?: string;
  @IsOptional() @Matches(DAY, { message: "to must be YYYY-MM-DD" }) to?: string;
  @IsOptional() @IsString() @Matches(/^[A-Z_]{2,40}$/) source?: string;
  @IsOptional() @IsString() @Length(1, 20) account?: string;
  // The number an entry came from (an expense, a receipt, a journal) or a word of its note.
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class LedgerQueryDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsString() @Length(1, 20) account!: string;
  @Matches(DAY, { message: "from must be YYYY-MM-DD" }) from!: string;
  @Matches(DAY, { message: "to must be YYYY-MM-DD" }) to!: string;
  @IsOptional()
  @Matches(CURRENCY, { message: "currency looks like SDG" })
  currency?: string;
}

// ---------- Chart of accounts ----------

export class CreateAccountDto {
  @Matches(/^\d{3,8}$/, {
    message: "An account number is three to eight digits",
  })
  code!: string;
  @IsString() @Transform(clean) @Length(2, 120) nameAr!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(120) nameEn?: string;
  @IsIn(ACCOUNT_TYPES) type!: (typeof ACCOUNT_TYPES)[number];
  /** The heading it goes under; without one, the main heading of its type. */
  @IsOptional() @IsString() @Length(1, 20) parentCode?: string;
  /** true: a heading other accounts go under, which receives no entries. */
  @IsOptional() @IsBoolean() isHeading?: boolean;
  /** Money itself, like a second bank account: the cash flow statement follows it. Assets only. */
  @IsOptional() @IsBoolean() isCash?: boolean;
}

export class UpdateAccountDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 120) nameAr?: string;
  @IsOptional() @IsString() @Transform(clean) @Length(2, 120) nameEn?: string;
  @IsOptional() @IsString() @Length(1, 20) parentCode?: string;
  @IsOptional() @IsBoolean() isCash?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

// ---------- Manual journals ----------

export class JournalLineDto {
  @IsString() @Length(1, 20) accountCode!: string;
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "debit looks like 1500.00" })
  debit?: string;
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "credit looks like 1500.00" })
  credit?: string;
  @IsOptional()
  @IsString()
  @Transform(clean)
  @MaxLength(200)
  description?: string;
}

export class CreateJournalDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsIn(JOURNAL_KINDS) kind?: (typeof JOURNAL_KINDS)[number];
  @Matches(DAY, { message: "entryDate must be YYYY-MM-DD" }) entryDate!: string;
  @IsString() @Transform(clean) @Length(3, 500) memo!: string;
  /** OPENING may come unbalanced or with one line: the difference goes to the opening balance account. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_JOURNAL_LINES)
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines!: JournalLineDto[];
}

export class ListJournalsDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(JOURNAL_STATUSES) status?: JournalStatus;
  @IsOptional() @IsIn(JOURNAL_KINDS) kind?: (typeof JOURNAL_KINDS)[number];
  @IsOptional()
  @Matches(DAY, { message: "from must be YYYY-MM-DD" })
  from?: string;
  @IsOptional() @Matches(DAY, { message: "to must be YYYY-MM-DD" }) to?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

export class ApproveJournalDto {
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class RejectJournalDto {
  @IsString() @Transform(clean) @Length(3, 500) note!: string;
}

export class AccountingReasonDto {
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}

// ---------- Other income ----------

export class RecordIncomeDto {
  @IsUUID() branchId!: string;
  @IsString() @Length(1, 20) accountCode!: string;
  @Matches(MONEY_PATTERN, { message: "amount looks like 1500.00" })
  amount!: string;
  @IsEnum(PaymentMethod) method!: PaymentMethod;
  @Matches(DAY, { message: "receivedOn must be YYYY-MM-DD" })
  receivedOn!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(120) payer?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) reference?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class ListIncomeDto extends PaginationDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(INCOME_STATUSES) status?: IncomeStatus;
  @IsOptional() @IsString() @Length(1, 20) account?: string;
  @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @IsOptional()
  @Matches(DAY, { message: "from must be YYYY-MM-DD" })
  from?: string;
  @IsOptional() @Matches(DAY, { message: "to must be YYYY-MM-DD" }) to?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(100) q?: string;
}

// ---------- Months and settings ----------

export class MonthsQueryDto extends AccountingBranchDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}

export class CloseMonthDto extends AccountingBranchDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: "month must be YYYY-MM" })
  month!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class ReopenMonthDto extends AccountingBranchDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: "month must be YYYY-MM" })
  month!: string;
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}

export class UpdateAccountingSettingsDto extends AccountingBranchDto {
  @IsOptional() @IsBoolean() journalsEnabled?: boolean;
  /** Nobody posts a journal they wrote, whatever they may approve. */
  @IsOptional() @IsBoolean() secondPersonRequired?: boolean;
  /** How many days back a journal or other income may be dated; 0 means today only. */
  @IsOptional() @IsInt() @Min(0) @Max(366) backdateDays?: number;
  @IsOptional() @IsBoolean() incomeEnabled?: boolean;
  @IsOptional() @IsBoolean() incomeReferenceRequired?: boolean;
  /** Close each month by itself, closeAfterDays days after it ends. */
  @IsOptional() @IsBoolean() autoCloseMonth?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(28) closeAfterDays?: number;
}
