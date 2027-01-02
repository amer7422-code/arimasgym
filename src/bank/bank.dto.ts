import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";
import { PaginationDto } from "../common/pagination";

const clean = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Signed: an account can be overdrawn, and money goes out of it. */
const SIGNED_MONEY = /^-?\d{1,10}(\.\d{1,2})?$/;

export const MAX_LINES_AT_ONCE = 500;
export const MAX_MATCHED_ENTRIES = 200;

export class BankBranchDto {
  @IsUUID() branchId!: string;
}

export class ListStatementsDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsString() @Length(1, 20) account?: string;
}

export class CreateStatementDto extends BankBranchDto {
  @IsString() @Length(1, 20) accountCode!: string;
  @Matches(DAY, { message: "startsOn must be YYYY-MM-DD" }) startsOn!: string;
  @Matches(DAY, { message: "endsOn must be YYYY-MM-DD" }) endsOn!: string;
  @Matches(SIGNED_MONEY, { message: "openingBalance looks like 1500.00" })
  openingBalance!: string;
  @Matches(SIGNED_MONEY, { message: "closingBalance looks like 1500.00" })
  closingBalance!: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class UpdateStatementDto {
  /** Only for an account's first statement; later ones begin where the one before ended. */
  @IsOptional()
  @Matches(SIGNED_MONEY, { message: "openingBalance looks like 1500.00" })
  openingBalance?: string;
  @IsOptional()
  @Matches(SIGNED_MONEY, { message: "closingBalance looks like 1500.00" })
  closingBalance?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class StatementLineDto {
  @Matches(DAY, { message: "bookedOn must be YYYY-MM-DD" }) bookedOn!: string;
  @IsOptional()
  @IsString()
  @Transform(clean)
  @MaxLength(200)
  description?: string;
  @IsOptional() @IsString() @Transform(clean) @MaxLength(80) reference?: string;
  /** Above zero came in, below zero went out. */
  @Matches(SIGNED_MONEY, { message: "amount looks like 1500.00 or -1500.00" })
  amount!: string;
}

export class AddStatementLinesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES_AT_ONCE)
  @ValidateNested({ each: true })
  @Type(() => StatementLineDto)
  lines!: StatementLineDto[];
}

export class MatchLineDto {
  /** Lines of the books. None, with charge, records the whole line as a bank charge. */
  @IsArray()
  @ArrayMaxSize(MAX_MATCHED_ENTRIES)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  entries!: string[];
  /** What the bank kept is posted as a bank charge; without it the two sides must be equal. */
  @IsOptional() @IsBoolean() charge?: boolean;
}

export class OffsetEntriesDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_MATCHED_ENTRIES)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  entries!: string[];
}

export class CloseStatementDto {
  /** Needed when a difference is left. */
  @IsOptional() @IsString() @Transform(clean) @MaxLength(500) note?: string;
}

export class BankReasonDto {
  @IsString() @Transform(clean) @Length(3, 500) reason!: string;
}
