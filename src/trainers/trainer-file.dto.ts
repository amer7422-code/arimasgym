import { Transform } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";

// TRN-FILE-01.

const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;
const clean = ({ value }: { value: unknown }): unknown =>
  typeof value === "string" ? value.trim() : value;
const cleanOrNull = ({ value }: { value: unknown }): unknown =>
  typeof value === "string" ? value.trim() || null : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class TrainerFileQueryDto {
  @IsUUID() branchId!: string;
}

export class TrainerReportQueryDto extends TrainerFileQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month!: string;
}

export class TrainerScheduleQueryDto extends TrainerFileQueryDto {
  @Matches(DAY) from!: string;
  @Matches(DAY) to!: string;
  // Left out: every trainer of the branch.
  @IsOptional() @IsUUID() trainerId?: string;
}

// The whole file is written each time, so a field that is left out is empty.
export class SaveTrainerProfileDto extends TrainerFileQueryDto {
  @IsArray()
  @ArrayMaxSize(10)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item: unknown) =>
          typeof item === "string" ? item.trim().replace(/\s+/g, " ") : item,
        )
      : value,
  )
  @IsString({ each: true })
  @Length(2, 40, { each: true })
  specialities!: string[];
  @ValidateIf(filled) @Transform(cleanOrNull) @IsString() @MaxLength(600) bio?:
    string | null;
  @ValidateIf(filled) @IsInt() @Min(1950) @Max(2100) experienceSince?:
    number | null;
}

export class SaveTrainerCertificateDto extends TrainerFileQueryDto {
  @Transform(clean) @IsString() @Length(2, 120) title!: string;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(120)
  issuer?: string | null;
  @ValidateIf(filled) @Transform(cleanOrNull) @Matches(DAY) issuedOn?:
    string | null;
  @ValidateIf(filled) @Transform(cleanOrNull) @Matches(DAY) expiresOn?:
    string | null;
}

export class PlanAppointmentDto extends TrainerFileQueryDto {
  @IsUUID() subscriptionId!: string;
  @Matches(DAY) date!: string;
  // Minutes after midnight in the branch's time.
  @IsInt() @Min(0) @Max(1435) minute!: number;
  @IsInt() @Min(15) @Max(240) duration!: number;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  note?: string | null;
  // The same day and time every week; a week that cannot be planned is left out and named in the answer.
  @IsOptional() @IsInt() @Min(1) @Max(12) weeks?: number;
  // The missed session this one stands in for.
  @IsOptional() @IsUUID() makeUpForId?: string;
}

export class MoveAppointmentDto {
  @Matches(DAY) date!: string;
  @IsInt() @Min(0) @Max(1435) minute!: number;
  @IsInt() @Min(15) @Max(240) duration!: number;
}

export class AppointmentReasonDto {
  @Transform(clean) @IsString() @Length(3, 300) reason!: string;
}

export class AppointmentNoteDto {
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(300)
  reason?: string | null;
}

export class AppointmentDoneDto {
  // True records one more trainer session on a day that already has one.
  @IsOptional() @IsBoolean() again?: boolean;
}
