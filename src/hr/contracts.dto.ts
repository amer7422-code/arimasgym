import { Transform, Type } from 'class-transformer';
import { IsDefined, IsObject, IsOptional, IsString, Length, Matches, MaxLength, ValidateNested } from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class ContractVersionInputDto {
  @Matches(DATE_ONLY)
  startsOn!: string;

  @IsOptional()
  @Matches(DATE_ONLY)
  endsOn?: string | null;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(2, 40)
  employmentType!: string;

  @IsOptional()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(2, 40)
  compensationType?: string | null;

  @IsOptional()
  @Matches(/^\d{1,16}(?:\.\d{1,2})?$/)
  compensationAmount?: string | null;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  compensationCurrency?: string | null;

  @IsOptional()
  @Matches(/^[A-Z_]{2,32}$/)
  compensationFrequency?: string | null;

  @IsOptional()
  @IsObject()
  benefitsSnapshot?: Record<string, unknown> | null;

  @IsOptional()
  @IsObject()
  termsSnapshot?: Record<string, unknown> | null;
}

export class CreateEmployeeContractDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Matches(/^[A-Z0-9][A-Z0-9._/-]{2,63}$/)
  contractNumber!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(2, 40)
  contractType!: string;

  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  employeeProfileId!: string;

  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  employmentPeriodId!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => ContractVersionInputDto)
  initialVersion!: ContractVersionInputDto;
}

export class UpdateEmployeeContractVersionDto {
  @IsOptional()
  @Matches(DATE_ONLY)
  startsOn?: string;

  @IsOptional()
  @Matches(DATE_ONLY)
  endsOn?: string | null;

  @IsOptional()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(2, 40)
  employmentType?: string;

  @IsOptional()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(2, 40)
  compensationType?: string | null;

  @IsOptional()
  @Matches(/^\d{1,16}(?:\.\d{1,2})?$/)
  compensationAmount?: string | null;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  compensationCurrency?: string | null;

  @IsOptional()
  @Matches(/^[A-Z_]{2,32}$/)
  compensationFrequency?: string | null;

  @IsOptional()
  @IsObject()
  benefitsSnapshot?: Record<string, unknown> | null;

  @IsOptional()
  @IsObject()
  termsSnapshot?: Record<string, unknown> | null;
}

export class ContractListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;
}

export class TerminateEmployeeContractDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(3, 500)
  reason!: string;
}
