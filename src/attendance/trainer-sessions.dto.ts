import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';

const clean = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class TrainerSessionsQueryDto {
  @IsUUID() branchId!: string;
}

export class CompleteTrainerSessionDto {
  @IsUUID() branchId!: string;
  // True records one more session on a day that already has one.
  @IsOptional() @IsBoolean() again?: boolean;
}

export class ReverseTrainerSessionDto {
  @Transform(clean) @IsString() @Length(3, 300) reason!: string;
}
