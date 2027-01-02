import { Module } from "@nestjs/common";
import { FinanceModule } from "../domain.modules";
import { AssetsController } from "./assets.controller";
import { AssetsService } from "./assets.service";
import { DepreciationService } from "./depreciation.service";
import { FinanceSettingsController } from "./finance-settings.controller";
import { FinanceSettingsService } from "./finance-settings.service";

// FIN-PAGES-01: what the club owns and what it loses each month. Entries are written only through FinanceModule's LedgerService.
@Module({
  imports: [FinanceModule],
  controllers: [AssetsController, FinanceSettingsController],
  providers: [AssetsService, DepreciationService, FinanceSettingsService],
})
export class AssetsModule {}
