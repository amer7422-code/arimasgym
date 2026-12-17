import { Module } from '@nestjs/common';
import { ShiftPlanController, ShiftTemplatesController } from './shifts.controller';
import { ShiftsService } from './shifts.service';
import { StaffAttendanceController } from './staff-attendance.controller';
import { StaffAttendanceService } from './staff-attendance.service';

// HR-SHIFTS-03: staff shifts and staff attendance.
@Module({
  controllers: [ShiftTemplatesController, ShiftPlanController, StaffAttendanceController],
  providers: [ShiftsService, StaffAttendanceService],
  exports: [ShiftsService, StaffAttendanceService],
})
export class StaffShiftsModule {}
