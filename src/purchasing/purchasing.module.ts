import { Module } from "@nestjs/common";
import { CatalogModule } from "../catalog/catalog.module";
import { ExpensesModule } from "../finance/expenses.module";
import { PurchasesService } from "./purchases.service";
import {
  PurchasesController,
  StockTransfersController,
  SuppliersController,
} from "./purchasing.controller";
import { TransfersService } from "./transfers.service";

// INV-01: suppliers, purchases and transfers. Stock is written only through CatalogModule (InventoryService), and money
// only through ExpensesModule.
@Module({
  imports: [CatalogModule, ExpensesModule],
  controllers: [
    SuppliersController,
    PurchasesController,
    StockTransfersController,
  ],
  providers: [PurchasesService, TransfersService],
})
export class PurchasingModule {}
