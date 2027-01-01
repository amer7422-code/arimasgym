import { Transform } from "class-transformer";
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from "class-validator";

// SMALL-01.

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class DuplicatesQueryDto {
  @IsOptional() @IsUUID() branchId?: string;
}

export class MemberPairDto {
  @IsUUID() keepId!: string;
  @IsUUID() duplicateId!: string;
}

export class MergeMembersDto extends MemberPairDto {
  @Transform(trimmed) @IsString() @Length(3, 500) reason!: string;
}

export class DismissDuplicateDto {
  @IsUUID() firstId!: string;
  @IsUUID() secondId!: string;
}

export class OverlapsQueryDto {
  @IsOptional() @IsUUID() branchId?: string;
}

export class ExportMembersQueryDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(["ACTIVE", "INACTIVE", "BLOCKED"]) status?:
    "ACTIVE" | "INACTIVE" | "BLOCKED";
}
