import { Module } from "@nestjs/common";
import { FinanceModule } from "../domain.modules";
import { AccountingReportsService } from "./accounting-reports.service";
import { AccountingController } from "./accounting.controller";
import { AccountsService } from "./accounts.service";
import { JournalsService } from "./journals.service";
import { MonthsService } from "./months.service";
import { OtherIncomeService } from "./other-income.service";

// ACC-02: accounting. Entries are written only through FinanceModule's LedgerService, and months closed only through its
// FinancialPeriodService.
@Module({
  imports: [FinanceModule],
  controllers: [AccountingController],
  providers: [
    AccountsService,
    AccountingReportsService,
    JournalsService,
    OtherIncomeService,
    MonthsService,
  ],
})
export class AccountingModule {}
