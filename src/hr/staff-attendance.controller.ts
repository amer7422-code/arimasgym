import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  AttendanceCorrectionsQueryDto,
  AttendanceDailyQueryDto,
  CreateAttendanceCorrectionDto,
  DecideAttendanceCorrectionDto,
  MyAttendanceQueryDto,
  RecordAttendanceDto,
  ScanStaffCodeDto,
} from './shifts.dto';
import {
  StaffAttendanceService,
  type AttendanceCorrectionResponse,
  type AttendanceDailyResponse,
  type MyAttendanceResponse,
  type StaffCodeResponse,
  type StaffScanResponse,
} from './staff-attendance.service';

// HR-SHIFTS-03: staff attendance. It never touches member check-in (/check-ins).
@Controller('hr/attendance')
export class StaffAttendanceController {
  constructor(private readonly attendance: StaffAttendanceService) {}

  @Get() @RequirePermission('hr.attendance.read', { scope: 'branch' })
  daily(@CurrentStaff() actor: StaffContext, @Query() q: AttendanceDailyQueryDto): Promise<AttendanceDailyResponse> {
    return this.attendance.daily(actor, q);
  }

  // The caller's own code and records: any staff account with an employee file, never the kiosk.
  @Get('me/code')
  myCode(@CurrentStaff() actor: StaffContext): Promise<StaffCodeResponse> {
    return this.attendance.myCode(actor);
  }

  @Get('me')
  mine(@CurrentStaff() actor: StaffContext, @Query() q: MyAttendanceQueryDto): Promise<MyAttendanceResponse> {
    return this.attendance.mine(actor, q.from, q.to);
  }

  @Post('scan') @HttpCode(200) @Idempotent() @RequirePermission('hr.attendance.scan', { scope: 'branch' })
  scan(@CurrentStaff() actor: StaffContext, @Body() dto: ScanStaffCodeDto): Promise<StaffScanResponse> {
    return this.attendance.scan(actor, dto);
  }

  @Post('events') @Idempotent() @RequirePermission('hr.attendance.record', { scope: 'branch' })
  record(@CurrentStaff() actor: StaffContext, @Body() dto: RecordAttendanceDto): Promise<StaffScanResponse> {
    return this.attendance.record(actor, dto);
  }

  // Anyone may ask about their own attendance; the service checks the permissions for anyone else's.
  @Post('corrections')
  createCorrection(@CurrentStaff() actor: StaffContext, @Body() dto: CreateAttendanceCorrectionDto): Promise<AttendanceCorrectionResponse> {
    return this.attendance.createCorrection(actor, dto);
  }

  @Get('corrections') @RequirePermission('hr.attendance.read', { scope: 'branch' })
  corrections(@CurrentStaff() actor: StaffContext, @Query() q: AttendanceCorrectionsQueryDto): Promise<AttendanceCorrectionResponse[]> {
    return this.attendance.listCorrections(actor, q.branchId, q.status);
  }

  @Post('corrections/:id/approve') @HttpCode(200) @RequirePermission('hr.attendance.correct', { scope: 'branch' })
  approve(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideAttendanceCorrectionDto): Promise<AttendanceCorrectionResponse> {
    return this.attendance.decide(actor, id, 'APPROVED', dto.note ?? null);
  }

  @Post('corrections/:id/reject') @HttpCode(200) @RequirePermission('hr.attendance.correct', { scope: 'branch' })
  reject(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideAttendanceCorrectionDto): Promise<AttendanceCorrectionResponse> {
    return this.attendance.decide(actor, id, 'REJECTED', dto.note ?? null);
  }
}
