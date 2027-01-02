import { Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from "class-validator";
import { PaginationDto } from "../common/pagination";
import { MONTH_PATTERN } from "../targets/targets.rules";
import {
  HANDOVER_PARTS,
  MAX_RECEIVERS,
  type HandoverPart,
} from "./sales-team.rules";

// SALES-TEAM-01.

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class SalesTeamQueryDto {
  @IsUUID() branchId!: string;
  // YYYY-MM; the branch's current month when left out.
  @IsOptional() @Matches(MONTH_PATTERN) month?: string;
}

export class SalesCardQueryDto extends SalesTeamQueryDto {
  // Left out: the caller.
  @IsOptional() @IsUUID() userId?: string;
}

export class HandoverBranchDto {
  @IsUUID() branchId!: string;
}

export class HandoverListDto extends PaginationDto {
  @IsUUID() branchId!: string;
}

export class HandOverDto {
  @IsUUID() branchId!: string;
  @IsUUID() fromUserId!: string;
  // More than one: the customers are shared among them, one to each in turn.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_RECEIVERS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  toUserIds!: string[];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(HANDOVER_PARTS, { each: true })
  parts!: HandoverPart[];
  @Transform(trimmed) @IsString() @Length(3, 300) reason!: string;
}
