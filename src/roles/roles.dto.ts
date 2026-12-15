import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import type { StaffRole } from '@prisma/client';
import { CUSTOM_ROLE_BASES } from '../common/permissions';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PermissionChangeDto {
  @IsString() @MaxLength(64) permission!: string;
  // true: granted; false: not granted; null: remove the setting, so the default applies again.
  @ValidateIf((_o, v) => v !== null) @IsBoolean() granted!: boolean | null;
}

// PUT /roles/{role}/permissions. branchId null (or omitted): the organization setting of the role.
export class SetRolePermissionsDto {
  @IsOptional() @IsUUID() branchId?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PermissionChangeDto)
  changes!: PermissionChangeDto[];

  @IsString() @Length(3, 300) reason!: string;
}

// POST /roles/{role}/permissions/reset: removes the settings at this level, so the defaults apply again.
export class ResetRolePermissionsDto {
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsString() @Length(3, 300) reason!: string;
}

export class CreateCustomRoleDto {
  @Transform(trim) @IsString() @Length(2, 60) name!: string;
  @IsOptional() @IsString() @MaxLength(200) description?: string;
  @IsIn(CUSTOM_ROLE_BASES as StaffRole[]) baseRole!: StaffRole;
  // «ابدأ من»: a system role or the id of a custom role whose permissions are copied. Omitted: nothing granted.
  @IsOptional() @IsString() @MaxLength(64) startFrom?: string;
}

export class CloneCustomRoleDto {
  @Transform(trim) @IsString() @Length(2, 60) name!: string;
}

export class UpdateCustomRoleDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 60) name?: string;
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsString() @MaxLength(200) description?: string | null;
}

export class RolePermissionsQueryDto {
  @IsOptional() @IsUUID() branchId?: string;
}

export class RolePermissionHistoryQueryDto {
  @IsOptional() @IsString() @MaxLength(64) role?: string;
  @IsOptional() @IsUUID() branchId?: string;
}
