import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { FinanceModule } from '../domain.modules';
import { PosHeldOrdersController, PosSalesController } from './pos.controller';
import { PosService } from './pos.service';

// The point of sale owns pos_sales. Money is written only through FinanceModule (LedgerService is the only
// journal writer) and stock only through InventoryService.
@Module({
  imports: [FinanceModule, CatalogModule],
  controllers: [PosSalesController, PosHeldOrdersController],
  providers: [PosService],
})
export class PosModule {}
