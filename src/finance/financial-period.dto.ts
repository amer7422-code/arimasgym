import { IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export class CreateFinancialPeriodDto {
  @IsUUID() branchId!: string;
  @IsString() @Length(2, 120) @Matches(/\S/) name!: string;
  @Matches(DATE) startsOn!: string;
  @Matches(DATE) endsOn!: string;
}
export class PeriodReasonDto { @IsString() @Length(2, 500) @Matches(/\S/) reason!: string; }
export class ListFinancialPeriodsDto { @IsOptional() @IsUUID() branchId?: string; }

export class UpdateFinancialPeriodSettingsDto {
  @IsString() @Matches(/^(AUTO_DAILY|MANUAL|DISABLED)$/) mode!: 'AUTO_DAILY' | 'MANUAL' | 'DISABLED';
  @IsOptional() @IsString() @Matches(DATE) effectiveFrom?: string;
}
