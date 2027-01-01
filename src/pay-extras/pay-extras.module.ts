import { Module } from "@nestjs/common";
import { PayrollModule } from "../hr/payroll.module";
import { AllowancesService } from "./allowances.service";
import { OvertimeService } from "./overtime.service";
import {
  AllowancesController,
  OvertimeController,
} from "./pay-extras.controller";

// PAY-EXTRAS-01: fixed allowances and approved overtime. No money is written here: who a branch pays comes from
// PayrollModule, and putting both on a payslip is payroll's (pay-extras-payroll.ts).
@Module({
  imports: [PayrollModule],
  controllers: [OvertimeController, AllowancesController],
  providers: [OvertimeService, AllowancesService],
})
export class PayExtrasModule {}
