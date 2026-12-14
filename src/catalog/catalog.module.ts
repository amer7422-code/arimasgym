import { Module } from '@nestjs/common';
import { CatalogCategoriesController, CatalogProductsController, CatalogUnitsController } from './catalog.controller';
import { CatalogService } from './catalog.service';

// Catalog owns product, category, unit, barcode and image tables and is their only writer.
// POS, inventory and the customer store will read the catalog through this module, not a second registry.
@Module({
  controllers: [CatalogUnitsController, CatalogCategoriesController, CatalogProductsController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
