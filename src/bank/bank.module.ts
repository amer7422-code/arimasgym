import { Module } from "@nestjs/common";
import { FinanceModule } from "../domain.modules";
import { BankController } from "./bank.controller";
import { BankService } from "./bank.service";

// FIN-PAGES-01: bank matching. A bank charge is written only through FinanceModule's LedgerService.
@Module({
  imports: [FinanceModule],
  controllers: [BankController],
  providers: [BankService],
})
export class BankModule {}
