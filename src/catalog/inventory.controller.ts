import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import type { PageResult } from '../common/pagination';
import {
  AdjustStockDto, LowStockQueryDto, MovementListQueryDto, OpenStockDto, ProductProfitQueryDto, SetCostDto, SetThresholdDto, StockCountDto, StockOverviewQueryDto,
} from './inventory.dto';
import { InventoryService, type LowStockResponse, type StockCostResponse, type StockCountResponse, type StockMovementResponse, type StockResponse } from './inventory.service';
import { StockReportsService, type ProductProfitResponse, type StockOverviewResponse } from './stock-reports.service';

// Stock is read with stock.read and changed with stock.adjust; what it cost needs stock.cost.read. Branch scope is checked
// in the services.
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService, private readonly reports: StockReportsService) {}

  // INV-01: every active product of a branch with its balance; costs and value only for stock.cost.read.
  @Get('stock')
  @RequirePermission('stock.read', { scope: 'branch' })
  overview(@CurrentStaff() staff: StaffContext, @Query() query: StockOverviewQueryDto): Promise<StockOverviewResponse> {
    return this.reports.overview(staff, query.branchId);
  }

  @Get('profit')
  @RequirePermission('stock.cost.read', { scope: 'branch' })
  profit(@CurrentStaff() staff: StaffContext, @Query() query: ProductProfitQueryDto): Promise<ProductProfitResponse> {
    return this.reports.profit(staff, query);
  }

  // The differences are added to the balance, so the same count sent twice must not count twice.
  @Post('counts')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('stock.adjust', { scope: 'branch' })
  count(@CurrentStaff() staff: StaffContext, @Body() dto: StockCountDto): Promise<StockCountResponse> {
    return this.inventory.count(staff, dto);
  }

  @Get('products/:id/cost')
  @RequirePermission('stock.cost.read', { scope: 'branch' })
  cost(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<StockCostResponse> {
    return this.inventory.cost(staff, id);
  }

  @Put('products/:id/cost')
  @RequirePermission('stock.adjust', 'stock.cost.read', { scope: 'branch' })
  setCost(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetCostDto): Promise<StockCostResponse> {
    return this.inventory.setCost(staff, id, dto);
  }

  @Get('low-stock')
  @RequirePermission('stock.read', { scope: 'branch' })
  lowStock(@CurrentStaff() staff: StaffContext, @Query() query: LowStockQueryDto): Promise<LowStockResponse> {
    return this.inventory.lowStock(staff, query);
  }

  @Get('products/:id/movements')
  @RequirePermission('stock.read', { scope: 'branch' })
  movements(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: MovementListQueryDto,
  ): Promise<PageResult<StockMovementResponse>> {
    return this.inventory.movements(staff, id, query);
  }

  @Post('products/:id/opening')
  @RequirePermission('stock.adjust', { scope: 'branch' })
  open(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OpenStockDto): Promise<StockResponse> {
    return this.inventory.open(staff, id, dto);
  }

  @Post('products/:id/adjustments')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('stock.adjust', { scope: 'branch' })
  adjust(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdjustStockDto): Promise<StockResponse> {
    return this.inventory.adjust(staff, id, dto);
  }

  @Put('products/:id/threshold')
  @RequirePermission('stock.adjust', { scope: 'branch' })
  setThreshold(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetThresholdDto): Promise<StockResponse> {
    return this.inventory.setThreshold(staff, id, dto);
  }
}
