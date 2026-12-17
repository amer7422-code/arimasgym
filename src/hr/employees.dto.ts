import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Length, Matches, ValidateIf } from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CreateEmployeeDto {
  @Transform(clean) @Length(2, 120) fullName!: string;
  @IsOptional() @IsUUID() userId?: string | null;
  @IsUUID() branchId!: string;
  @Transform(clean) @Length(2, 120) title!: string;
  @Matches(DATE_ONLY) startsOn!: string;
}

export class UpdateEmployeeDto {
  @ValidateIf((_object, value) => value !== undefined) @IsString() @Transform(clean) @Length(2, 120) fullName?: string;
}

export class CreateEmploymentPeriodDto {
  @IsUUID() employeeProfileId!: string;
  @IsUUID() branchId!: string;
  @Transform(clean) @Length(2, 120) title!: string;
  @Matches(DATE_ONLY) startsOn!: string;
  @IsOptional() @Matches(DATE_ONLY) endsOn?: string | null;
}

export class CreatePlacementDto {
  @IsUUID() employmentPeriodId!: string;
  @IsUUID() employeeProfileId!: string;
  @IsUUID() branchId!: string;
  @Transform(clean) @Length(2, 120) title!: string;
  @Matches(DATE_ONLY) startsOn!: string;
  @IsOptional() @Matches(DATE_ONLY) endsOn?: string | null;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
}

// HR-SCREENS-06: move the main workplace to another branch from a date; the title stays unless a new one is given.
export class TransferPlacementDto {
  @IsUUID() employeeProfileId!: string;
  @IsUUID() branchId!: string;
  @Matches(DATE_ONLY) startsOn!: string;
  @IsOptional() @Transform(clean) @Length(2, 120) title?: string;
}

export class ClosePlacementDto {
  @Matches(DATE_ONLY) endsOn!: string;
}

export class CloseEmploymentPeriodDto {
  @Matches(DATE_ONLY) endsOn!: string;
}
