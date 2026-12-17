import { Module } from '@nestjs/common';
import { FinanceModule } from '../domain.modules';
import { PayrollController } from './payroll.controller';
import { PayrollService } from './payroll.service';
import { StaffShiftsModule } from './shifts.module';

// HR-PAYROLL-05: monthly payroll. Money is written only through FinanceModule (LedgerService); absences come from
// the shift plan and attendance of StaffShiftsModule.
@Module({
  imports: [FinanceModule, StaffShiftsModule],
  controllers: [PayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
