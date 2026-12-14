import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import { CancelSaleDto, CreateSaleDto, SaleListQueryDto } from './pos.dto';
import type { PosSalePageResponse, PosSaleResponse } from './pos.response';
import { PosService } from './pos.service';

// Sell with pos.sell (a discount also needs pos.discount), cancel with pos.cancel, read orders with order.read.
// Branch scope is checked in PosService. Selling and cancelling move money, so both need an Idempotency-Key;
// the interceptor validates it, and PosService also stores it with the sale / cancellation in the same
// transaction, so a retry can never sell or refund twice.
@Controller('pos/sales')
export class PosSalesController {
  constructor(private readonly pos: PosService) {}

  @Post()
  @Idempotent()
  @RequirePermission('pos.sell')
  create(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: CreateSaleDto,
    @Headers('idempotency-key') idempotencyKey: string,
  ): Promise<PosSaleResponse> {
    return this.pos.create(staff, dto, idempotencyKey);
  }

  @Get()
  @RequirePermission('order.read')
  list(@CurrentStaff() staff: StaffContext, @Query() query: SaleListQueryDto): Promise<PosSalePageResponse> {
    return this.pos.list(staff, query);
  }

  @Get(':id')
  @RequirePermission('order.read')
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PosSaleResponse> {
    return this.pos.get(staff, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('pos.cancel')
  cancel(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelSaleDto,
    @Headers('idempotency-key') idempotencyKey: string,
  ): Promise<PosSaleResponse> {
    return this.pos.cancel(staff, id, dto, idempotencyKey);
  }
}
