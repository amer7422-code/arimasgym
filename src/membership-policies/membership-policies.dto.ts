import { Type, Transform } from 'class-transformer';
import { IsEnum, IsInt, IsObject, IsOptional, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { MembershipPolicyKind, MembershipPolicyStatus } from '@prisma/client';
import { PaginationDto } from '../common/pagination';

export class CreateMembershipPolicyDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @Matches(/^[A-Z0-9][A-Z0-9._-]{1,63}$/)
  code!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(2, 120)
  name!: string;

  @IsEnum(MembershipPolicyKind)
  kind!: MembershipPolicyKind;

  @IsOptional()
  @IsUUID()
  branchId?: string | null;

  @IsObject()
  definition!: Record<string, unknown>;
}

export class CreateMembershipPolicyVersionDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  expectedCurrentVersion!: number;

  @IsObject()
  definition!: Record<string, unknown>;
}

export class MembershipPolicyListQueryDto extends PaginationDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsEnum(MembershipPolicyKind)
  kind?: MembershipPolicyKind;

  @IsOptional()
  @IsEnum(MembershipPolicyStatus)
  status?: MembershipPolicyStatus;
}
