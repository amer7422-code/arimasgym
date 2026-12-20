import { ArrayMinSize, IsArray, IsOptional, IsString, IsUUID, Length, Matches, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
export class ManualJournalLineDto {
  @IsString() @Length(1, 64) accountCode!: string;
  @IsOptional() @IsUUID() memberId?: string;
  @Matches(/^\d+(\.\d{1,2})?$/) debit!: string;
  @Matches(/^\d+(\.\d{1,2})?$/) credit!: string;
  @IsOptional() @IsString() @Length(1, 250) description?: string;
}
export class CreateManualJournalDraftDto {
  @IsUUID() branchId!: string;
  @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsString() @Length(2, 500) memo!: string;
  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => ManualJournalLineDto) lines!: ManualJournalLineDto[];
}
export class ReplaceManualJournalLinesDto {
  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => ManualJournalLineDto) lines!: ManualJournalLineDto[];
}
export class RejectManualJournalDto {
  @IsString() @Length(2, 500) reason!: string;
}
export class ReverseManualJournalDto {
  @IsOptional() @IsString() @Length(2, 500) memo?: string;
}
