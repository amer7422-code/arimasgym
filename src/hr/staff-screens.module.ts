import { Module } from '@nestjs/common';
import { EmployeesModule } from './employees.module';
import { LeavesModule } from './leaves.module';
import { PayrollModule } from './payroll.module';
import { PeopleModule } from './people/people.module';
import { StaffShiftsModule } from './shifts.module';
import { StaffScreensController } from './staff-screens.controller';
import { StaffScreensService } from './staff-screens.service';

// HR-SCREENS-06: screens over the other HR modules; it owns only the screen switches.
@Module({
  imports: [EmployeesModule, StaffShiftsModule, LeavesModule, PayrollModule, PeopleModule],
  controllers: [StaffScreensController],
  providers: [StaffScreensService],
})
export class StaffScreensModule {}
