import { Module } from '@nestjs/common';
import { CatalogCategoriesController, CatalogProductsController, CatalogUnitsController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { StockReportsService } from './stock-reports.service';

// Catalog owns product, category, unit, barcode and image tables; inventory owns stock balances and stock
// movements. Each is the only writer of its tables. POS and the customer store will use these services.
@Module({
  controllers: [CatalogUnitsController, CatalogCategoriesController, CatalogProductsController, InventoryController],
  providers: [CatalogService, InventoryService, StockReportsService],
  exports: [CatalogService, InventoryService],
})
export class CatalogModule {}
