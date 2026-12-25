import { Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from "class-validator";

const clean = ({ value }: { value: unknown }): unknown =>
  typeof value === "string" ? value.trim() : value;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class TrainerBranchQueryDto {
  @IsUUID() branchId!: string;
}

export class TrainerMembersQueryDto extends TrainerBranchQueryDto {
  // Left out: the members who have trainer sessions and no trainer.
  @IsOptional() @IsUUID() trainerId?: string;
}

export class TrainerPeriodQueryDto extends TrainerBranchQueryDto {
  @Matches(DAY) from!: string;
  @Matches(DAY) to!: string;
}

export class MoveTrainerMembersDto {
  @IsUUID() branchId!: string;
  // Left out: the members had no trainer.
  @IsOptional() @IsUUID() fromTrainerId?: string;
  @IsUUID() toTrainerId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  subscriptionIds!: string[];
  @IsOptional()
  @Transform(clean)
  @IsString()
  @Length(3, 300)
  reason?: string;
  // True moves them though the trainer goes past the most members one trainer takes.
  @IsOptional() @IsBoolean() overCapacity?: boolean;
}
