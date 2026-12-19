import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { INVITE_CODE_PATTERN } from '../members/referrals';
import { AttendanceService } from './attendance.service';
import type { CheckInPageResponse, CheckInResponse } from './attendance.response';
import { PaginationDto } from '../common/pagination';

export class CheckInDto {
  @IsUUID() branchId!: string;
  @IsOptional() @IsUUID() memberId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) memberNo?: number;
  @IsOptional() @IsString() @MaxLength(400) qrToken?: string;
  // REF-001: an invited friend's one-visit pass.
  @IsOptional() @Matches(INVITE_CODE_PATTERN, { message: 'inviteCode looks like INV-ABCD2345' }) inviteCode?: string;
}

export class ListCheckInsDto extends PaginationDto {
  @IsUUID() branchId!: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) date?: string;
  @IsOptional() @IsUUID() memberId?: string;
}

@Controller('check-ins')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  // Used by reception (manual or scanner) and by kiosk accounts (KIOSK role).
  // Returns 201 with result ALLOWED or DENIED; a denial is a normal outcome, not an error.
  @Post()
  @RequirePermission('checkin.record', { scope: 'branch' })
  checkIn(@CurrentStaff() staff: StaffContext, @Body() dto: CheckInDto): Promise<CheckInResponse> {
    return this.attendance.checkIn(staff, dto);
  }

  @Get()
  @RequirePermission('checkin.history.read', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListCheckInsDto): Promise<CheckInPageResponse> {
    return this.attendance.list(staff, query.branchId, query.date, query, query.memberId);
  }
}


export class AttendanceCalendarQueryDto {
  @IsUUID() branchId!: string;
  @Matches(/^\\d{4}-\\d{2}-\\d{2}$/) from!: string;
  @Matches(/^\\d{4}-\\d{2}-\\d{2}$/) to!: string;
}

@Controller('members')
export class AttendanceCalendarController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get(':id/attendance-calendar')
  @RequirePermission('checkin.history.read', { scope: 'branch' })
  calendar(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) memberId: string,
    @Query() query: AttendanceCalendarQueryDto,
  ) {
    return this.attendance.memberCalendar(staff, memberId, query.branchId, query.from, query.to);
  }
}
