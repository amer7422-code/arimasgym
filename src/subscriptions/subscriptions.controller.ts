import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import { CancelDto, CreatePlanDto, FreezeDto, SellSubscriptionDto, UpdatePlanDto } from './subscriptions.dto';
import { SubscriptionsService } from './subscriptions.service';
import type { PlanResponse, SubscriptionCancelResponse, SubscriptionResponse, SubscriptionSaleResponse } from './subscriptions.response';

@Controller('plans')
export class PlansController {
  constructor(private readonly subs: SubscriptionsService) {}

  // Plans sold at a branch: the branch's own plans plus plans sold everywhere.
  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query('branchId') branchId?: string, @Query('includeInactive') includeInactive?: string): Promise<PlanResponse[]> {
    return this.subs.listPlans(staff, branchId, includeInactive === 'true');
  }

  @Post()
  @RequirePermission('plan.manage')
  create(@Body() dto: CreatePlanDto): Promise<PlanResponse> {
    return this.subs.createPlan(dto);
  }

  @Patch(':id')
  @RequirePermission('plan.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto): Promise<PlanResponse> {
    return this.subs.updatePlan(id, dto);
  }
}

@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subs: SubscriptionsService) {}

  @Post()
  @Idempotent()
  @RequirePermission('subscription.sell')
  sell(@CurrentStaff() staff: StaffContext, @Body() dto: SellSubscriptionDto): Promise<SubscriptionSaleResponse> {
    return this.subs.sell(staff, dto);
  }

  @Get(':id')
  @RequirePermission('member.read')
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<SubscriptionResponse> {
    return this.subs.get(staff, id);
  }

  @Post(':id/freeze')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.freeze')
  freeze(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FreezeDto): Promise<SubscriptionResponse> {
    return this.subs.freeze(staff, id, dto.reason);
  }

  @Post(':id/unfreeze')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.freeze')
  unfreeze(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<SubscriptionResponse> {
    return this.subs.unfreeze(staff, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.cancel')
  cancel(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto): Promise<SubscriptionCancelResponse> {
    return this.subs.cancel(staff, id, dto.reason);
  }
}
