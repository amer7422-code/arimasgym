import { BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  CancelSaleDto,
  CreateHeldOrderDto,
  ClaimHeldOrderDto,
  ConfirmHeldOrderDto,
  HeldOrderBranchQueryDto,
  CreateSaleDto,
  ResolveCashierSaleAttemptDto,
  ResolveSaleAttemptDto,
  SALE_ATTEMPT_KEY_PATTERN,
  SaleListQueryDto,
} from './pos.dto';
import type { PosHeldOrderClaimResponse, PosHeldOrderListResponse, PosHeldOrderResponse, PosSaleAttemptResolution, PosSalePageResponse, PosSaleResponse } from './pos.response';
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
  @RequirePermission('pos.sell', { scope: 'branch' })
  create(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: CreateSaleDto,
    @Headers('idempotency-key') idempotencyKey: string,
  ): Promise<PosSaleResponse> {
    return this.pos.create(staff, dto, idempotencyKey);
  }

  // Settling an attempt is safe to repeat (it has one final answer), so it needs no Idempotency-Key.
  // The cashier's own attempt: any signed-in staff member, for their own key only; branch access is checked
  // in PosService. No pos.sell, so an attempt can still be settled after that permission was removed.
  @Post('attempts/:key/resolve')
  @HttpCode(HttpStatus.OK)
  resolveOwnAttempt(
    @CurrentStaff() staff: StaffContext,
    @Param('key') key: string,
    @Body() dto: ResolveSaleAttemptDto,
  ): Promise<PosSaleAttemptResolution> {
    if (!SALE_ATTEMPT_KEY_PATTERN.test(key)) throw new BadRequestException('Invalid sale attempt key');
    return this.pos.resolveAttempt(staff, { cashierId: staff.userId, idempotencyKey: key, branchId: dto.branchId }, 'own');
  }

  // A manager settles another cashier's attempt in a branch where they hold pos.cancel.
  @Post('attempts/resolve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('pos.cancel', { scope: 'branch' })
  resolveCashierAttempt(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: ResolveCashierSaleAttemptDto,
  ): Promise<PosSaleAttemptResolution> {
    return this.pos.resolveAttempt(staff, { cashierId: dto.cashierId, idempotencyKey: dto.idempotencyKey, branchId: dto.branchId }, 'manager');
  }

  @Get()
  @RequirePermission('order.read', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query() query: SaleListQueryDto): Promise<PosSalePageResponse> {
    return this.pos.list(staff, query);
  }

  @Get(':id')
  @RequirePermission('order.read', { scope: 'branch' })
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PosSaleResponse> {
    return this.pos.get(staff, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('pos.cancel', { scope: 'branch' })
  cancel(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelSaleDto,
    @Headers('idempotency-key') idempotencyKey: string,
  ): Promise<PosSaleResponse> {
    return this.pos.cancel(staff, id, dto, idempotencyKey);
  }
}


// Held orders are shared by authorized POS staff across devices, but always within one branch.
// Holding and deleting a cart have no financial or inventory side effects.
@Controller('pos/held-orders')
export class PosHeldOrdersController {
  constructor(private readonly pos: PosService) {}

  @Get()
  @RequirePermission('pos.sell', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query() query: HeldOrderBranchQueryDto): Promise<PosHeldOrderListResponse> {
    return this.pos.listHeldOrders(staff, query.branchId);
  }

  @Post()
  @RequirePermission('pos.sell', { scope: 'branch' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateHeldOrderDto): Promise<PosHeldOrderResponse> {
    return this.pos.createHeldOrder(staff, dto);
  }

  @Post(':id/claim')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('pos.sell', { scope: 'branch' })
  claim(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ClaimHeldOrderDto,
  ): Promise<PosHeldOrderClaimResponse> {
    return this.pos.claimHeldOrder(staff, id, dto.branchId, dto.claimToken);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('pos.sell', { scope: 'branch' })
  confirm(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmHeldOrderDto,
  ): Promise<{ confirmed: true }> {
    return this.pos.confirmHeldOrder(staff, id, dto.branchId, dto.claimToken);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('pos.sell', { scope: 'branch' })
  async remove(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: HeldOrderBranchQueryDto,
  ): Promise<{ deleted: true }> {
    await this.pos.deleteHeldOrder(staff, id, query.branchId, query.claimToken);
    return { deleted: true };
  }
}
