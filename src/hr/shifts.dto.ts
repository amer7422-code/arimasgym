import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

// HR-SHIFTS-03: a reusable shift of one branch. Minutes after local midnight; an end at or before the start ends
// the next day.
export class CreateShiftTemplateDto {
  @IsUUID() branchId!: string;
  @IsString() @Transform(clean) @Length(2, 80) name!: string;
  @IsString() @Matches(COLOR) color!: string;
  @IsInt() @Min(0) @Max(1439) startMinute!: number;
  @IsInt() @Min(0) @Max(1439) endMinute!: number;
  @IsOptional() @IsInt() @Min(0) @Max(240) breakMinutes?: number;
  @IsOptional() @IsIn(['STRICT', 'FLEXIBLE']) kind?: 'STRICT' | 'FLEXIBLE';
  @IsOptional() @IsBoolean() overtimeAllowed?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) weekdays?: number[];
}

// Only the fields sent change. Shifts already planned keep the times they were planned with.
export class UpdateShiftTemplateDto {
  @IsOptional() @IsString() @Transform(clean) @Length(2, 80) name?: string;
  @IsOptional() @IsString() @Matches(COLOR) color?: string;
  @IsOptional() @IsInt() @Min(0) @Max(1439) startMinute?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1439) endMinute?: number;
  @IsOptional() @IsInt() @Min(0) @Max(240) breakMinutes?: number;
  @IsOptional() @IsIn(['STRICT', 'FLEXIBLE']) kind?: 'STRICT' | 'FLEXIBLE';
  @IsOptional() @IsBoolean() overtimeAllowed?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) weekdays?: number[];
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class ShiftPlanQueryDto {
  @IsUUID() branchId!: string;
  @Matches(DATE) from!: string;
  @Matches(DATE) to!: string;
}

// Puts one template on every chosen employee and day. replace: a day that already has a shift at this branch for that
// employee gets this one instead; otherwise the day is refused.
export class AssignShiftsDto {
  @IsUUID() branchId!: string;
  @IsUUID() templateId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all', { each: true }) employeeProfileIds!: string[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(62) @ArrayUnique() @Matches(DATE, { each: true }) dates!: string[];
  @IsOptional() @IsBoolean() replace?: boolean;
}

// Empties the chosen days of the chosen employees at this branch.
export class ClearShiftsDto {
  @IsUUID() branchId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all', { each: true }) employeeProfileIds!: string[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(62) @ArrayUnique() @Matches(DATE, { each: true }) dates!: string[];
}

// One week of a rotation: for each weekday (0 = Sunday ... 6 = Saturday) a template, or nothing for a day off.
export class RotationWeekDto {
  @IsArray() @ArrayMinSize(7) @ArrayMaxSize(7) days!: (string | null)[];
}

// A repeating pattern (for example a morning week, then a night week) laid on the chosen employees from startDate
// for the given number of weeks. Existing shifts on those days at this branch are replaced.
export class GenerateRotationDto {
  @IsUUID() branchId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all', { each: true }) employeeProfileIds!: string[];
  @Matches(DATE) startDate!: string;
  @IsInt() @Min(1) @Max(12) weeks!: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => RotationWeekDto) pattern!: RotationWeekDto[];
}

export class AttendanceSettingsQueryDto {
  @IsUUID() branchId!: string;
}

export class UpdateAttendanceSettingsDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsInt() @Min(0) @Max(120) lateGraceMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(120) earlyLeaveGraceMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(6) weekStartsOn?: number;
  // SHIFT-SWAP-01: limits on what staff ask for themselves. null means no limit.
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(5) @Max(720) permitMaxMinutes?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(31) permitsPerMonth?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(336) swapNoticeHours?: number;
}

export class AttendanceDailyQueryDto {
  @IsUUID() branchId!: string;
  @Matches(DATE) from!: string;
  @Matches(DATE) to!: string;
  @IsOptional() @IsUUID() employeeProfileId?: string;
}

export class MyAttendanceQueryDto {
  @Matches(DATE) from!: string;
  @Matches(DATE) to!: string;
}

// A manager records a clock-in or clock-out at the moment it happens. A past time is a correction instead.
export class RecordAttendanceDto {
  @IsUUID() branchId!: string;
  @IsUUID() employeeProfileId!: string;
  @IsIn(['IN', 'OUT']) type!: 'IN' | 'OUT';
}

export class ScanStaffCodeDto {
  @IsUUID() branchId!: string;
  @IsString() @Length(10, 400) code!: string;
}

// ADD: a missing clock-in or clock-out (type and occurredAt). MOVE: an event at the wrong time (eventId and
// occurredAt). VOID: an event that should not count (eventId).
export class CreateAttendanceCorrectionDto {
  @IsUUID() branchId!: string;
  @IsUUID() employeeProfileId!: string;
  @IsIn(['ADD', 'MOVE', 'VOID']) action!: 'ADD' | 'MOVE' | 'VOID';
  @IsOptional() @IsUUID() eventId?: string;
  @IsOptional() @IsIn(['IN', 'OUT']) type?: 'IN' | 'OUT';
  @IsOptional() @IsISO8601({ strict: true }) occurredAt?: string;
  @IsString() @Transform(clean) @Length(3, 300) reason!: string;
}

export class AttendanceCorrectionsQueryDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsIn(['PENDING', 'APPROVED', 'REJECTED']) status?: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export class DecideAttendanceCorrectionDto {
  @IsOptional() @IsString() @Transform(clean) @Length(0, 300) note?: string;
}
