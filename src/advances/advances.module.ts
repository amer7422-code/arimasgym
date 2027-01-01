import { Module } from "@nestjs/common";
import { FinanceModule } from "../domain.modules";
import { PayrollModule } from "../hr/payroll.module";
import { AdvancesController } from "./advances.controller";
import { AdvancesService } from "./advances.service";

// ADV-01: salary advances. Money is written only through FinanceModule (LedgerService), and who is paid how much comes
// from PayrollModule. Taking an advance from a payslip is payroll's (advance-payroll.ts).
@Module({
  imports: [FinanceModule, PayrollModule],
  controllers: [AdvancesController],
  providers: [AdvancesService],
})
export class AdvancesModule {}
