import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";

// SMALL-01.

const filled = (_: object, value: unknown) =>
  value !== undefined && value !== null;
const cleanOrNull = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() || null : value;

// The whole guide is written each time, so a field that is left out is empty.
export class SaveGuideDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(2, 160)
  title!: string;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(60)
  section?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(20000)
  body?: string | null;
  @ValidateIf(filled)
  @Transform(cleanOrNull)
  @IsString()
  @MaxLength(500)
  videoUrl?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
  @IsOptional() @IsBoolean() isPublished?: boolean;
}
