import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import type { PageResult } from '../common/pagination';
import { AdjustStockDto, LowStockQueryDto, MovementListQueryDto, OpenStockDto, SetThresholdDto } from './inventory.dto';
import { InventoryService, type LowStockResponse, type StockMovementResponse, type StockResponse } from './inventory.service';

// Stock is read with stock.read and changed with stock.adjust; branch scope is checked in InventoryService.
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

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
