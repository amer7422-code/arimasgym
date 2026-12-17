import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, IsUUID, Length, ValidateNested } from 'class-validator';

const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

// HR-STAFF-02: a team inside one branch.
export class CreateStaffTeamDto {
  @IsUUID() branchId!: string;
  @IsString() @Transform(clean) @Length(2, 80) name!: string;
}

// Only the fields sent change. archived: true takes the team out of every list; false brings it back.
export class UpdateStaffTeamDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 80) name?: string;
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class StaffTeamMemberDto {
  @IsUUID() userId!: string;
  @IsOptional() @IsBoolean() isLead?: boolean;
}

// Replaces the whole member list of the team.
export class SetStaffTeamMembersDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => StaffTeamMemberDto)
  members!: StaffTeamMemberDto[];
}
