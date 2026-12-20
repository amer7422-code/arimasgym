import { IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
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

export class HistoricalCalendarIntervalDto {
  @IsInt() @Min(0) @Max(6) weekday!: number;
  @IsInt() @Min(0) @Max(1439) openMinute!: number;
  @IsInt() @Min(1) @Max(1440) closeMinute!: number;
}

export class HistoricalCalendarClosureDto {
  @IsString() @Matches(DATE) startsOn!: string;
  @IsString() @Matches(DATE) endsOn!: string;
  @IsString() @Length(2, 500) @Matches(/\\S/) reason!: string;
}

export class ReconcileOperatingCalendarDto {
  @IsString() @Matches(DATE) startsOn!: string;
  @IsString() @Matches(DATE) endsOn!: string;
  @IsString() @Length(1, 100) timezone!: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => HistoricalCalendarIntervalDto)
  weeklyHours!: HistoricalCalendarIntervalDto[];
  @IsArray() @ValidateNested({ each: true }) @Type(() => HistoricalCalendarClosureDto)
  closures!: HistoricalCalendarClosureDto[];
  @IsString() @Length(3, 300) @Matches(/\\S/) evidenceReference!: string;
  @IsString() @Length(2, 500) @Matches(/\\S/) reason!: string;
  @IsBoolean() confirmed!: boolean;
}
