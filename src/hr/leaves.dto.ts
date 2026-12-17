import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';

const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const toInt = ({ value }: { value: unknown }) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;

// HR-LEAVES-04: a kind of leave for the whole organization. yearlyDays is the default number of days a year for
// every employee, or null for no yearly limit. paid is a mark only; it changes no pay.
export class CreateLeaveTypeDto {
  @IsString() @Transform(clean) @Length(2, 60) name!: string;
  @IsString() @Matches(COLOR) color!: string;
  @IsBoolean() paid!: boolean;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(366) yearlyDays?: number | null;
}

// Only the fields sent change. Requests already made keep the paid mark they were made with.
export class UpdateLeaveTypeDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 60) name?: string;
  @IsOptional() @IsString() @Matches(COLOR) color?: string;
  @IsOptional() @IsBoolean() paid?: boolean;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(366) yearlyDays?: number | null;
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class LeaveTypesQueryDto {
  @IsOptional() @IsIn(['true', 'false']) includeArchived?: 'true' | 'false';
}

// Whole calendar days from startsOn to endsOn, both included, inside one calendar year. Without employeeProfileId the
// request is the caller's own and waits for a decision; for someone else it needs hr.leaves.approve at the branch and
// is approved at once.
export class CreateLeaveRequestDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsUUID() employeeProfileId?: string;
  @IsUUID() leaveTypeId!: string;
  @Matches(DATE) startsOn!: string;
  @Matches(DATE) endsOn!: string;
  @IsString() @Transform(clean) @Length(3, 300) reason!: string;
}

export class LeaveRequestsQueryDto {
  @IsUUID() branchId!: string;
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']) status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  @IsOptional() @IsUUID() employeeProfileId?: string;
}

export class LeaveBalancesQueryDto {
  @IsUUID() branchId!: string;
  @Transform(toInt) @IsInt() @Min(2000) @Max(2100) year!: number;
}

export class MyLeavesQueryDto {
  @Transform(toInt) @IsInt() @Min(2000) @Max(2100) year!: number;
}

export class ApproveLeaveDto {
  @IsOptional() @IsString() @Transform(clean) @Length(0, 300) note?: string;
}

// A refusal always says why.
export class RejectLeaveDto {
  @IsString() @Transform(clean) @Length(3, 300) note!: string;
}

// One employee's own number of days of one type in one year, in place of the type's default. days null goes back to
// the default.
export class SetLeaveAllowanceDto {
  @IsUUID() employeeProfileId!: string;
  @IsUUID() leaveTypeId!: string;
  @IsInt() @Min(2000) @Max(2100) year!: number;
  @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(366) days!: number | null;
}
