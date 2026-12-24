import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  CancelDto, RejectCancelRequestDto, ChangeQuoteQueryDto, ChangeSubscriptionDto, CreatePlanDto, CreatePlanTypeDto, EditSubscriptionDto, ExpiringSubscriptionsQueryDto, FreezeDto, RejectTransferRequestDto, RenewalsSummaryQueryDto, RescheduleInstalmentsDto, SaleQuoteQueryDto, SellSubscriptionDto, SetPlanBranchPriceDto,
  SubscriptionRegisterQueryDto, SuspendSubscriptionDto, TransferSubscriptionDto, UpdatePlanDto, UpdatePlanTypeDto, UpdateSellerDto,
} from './subscriptions.dto';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionTransferService } from './transfer.service';
import { SubscriptionCancelRequestsService } from './cancel-requests.service';
import { SubscriptionChangeService } from './change.service';
import type {
  CancelQuoteResponse, CancelRequestResponse, ChangeQuoteResponse, ChangeRulesResponse, ExpiringSubscriptionsResponse, FreezeRulesResponse, InstalmentScheduleResponse, InstalmentsSummaryResponse, PlanResponse, RenewalsSummaryResponse, SaleQuoteResponse, SubscriptionCancelResponse, SubscriptionRegisterResponse, SubscriptionResponse,
  SubscriptionChangeResponse, SubscriptionSaleResponse, SubscriptionTransferResponse, TransferRequestResponse, TransferRulesResponse,
} from './subscriptions.response';

@Controller('plans')
export class PlansController {
  constructor(private readonly subs: SubscriptionsService) {}

  // Plans sold at a branch: the branch's own plans plus plans sold everywhere.
  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query('branchId') branchId?: string, @Query('includeInactive') includeInactive?: string): Promise<PlanResponse[]> {
    return this.subs.listPlans(staff, branchId, includeInactive === 'true');
  }

  @Post()
  @RequirePermission('plan.manage', { scope: 'mixed' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreatePlanDto): Promise<PlanResponse> {
    return this.subs.createPlan(staff, dto);
  }

  @Patch(':id')
  @RequirePermission('plan.manage', { scope: 'mixed' })
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto): Promise<PlanResponse> {
    return this.subs.updatePlan(staff, id, dto);
  }

  @Get('stats')
  @RequirePermission('plan.manage', { scope: 'mixed' })
  stats(
    @CurrentStaff() staff: StaffContext,
    @Query('branchId', ParseUUIDPipe) branchId: string,
    @Query('period') period?: 'all' | 'today' | '7d' | '30d' | '90d' | 'custom',
    @Query('dataScope') dataScope?: 'currentBranch' | 'accessibleBranches',
    @Query('periodFrom') periodFrom?: string,
    @Query('periodTo') periodTo?: string,
  ) {
    return this.subs.planStats(staff, branchId, { period, dataScope, periodFrom, periodTo });
  }

  @Post(':id/archive')
  @RequirePermission('plan.manage', { scope: 'mixed' })
  archive(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PlanResponse> {
    return this.subs.archivePlan(staff, id);
  }

  @Post(':id/unarchive')
  @RequirePermission('plan.manage', { scope: 'mixed' })
  unarchive(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PlanResponse> {
    return this.subs.unarchivePlan(staff, id);
  }

  // F-53: list price of an organization-wide plan at one branch, in the branch's currency.
  @Put(':id/branch-prices/:branchId')
  @RequirePermission('plan.manage', { scope: 'mixed' })
  setBranchPrice(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: SetPlanBranchPriceDto,
  ): Promise<PlanResponse> {
    return this.subs.setBranchPrice(staff, id, branchId, dto.price);
  }

  @Delete(':id/branch-prices/:branchId')
  @RequirePermission('plan.manage', { scope: 'mixed' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeBranchPrice(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Param('branchId', ParseUUIDPipe) branchId: string): Promise<void> {
    await this.subs.removeBranchPrice(staff, id, branchId);
  }
}


@Controller('plan-types')
export class PlanTypesController {
  constructor(private readonly subs: SubscriptionsService) {}

  @Get()
  @RequirePermission('plan.manage', { scope: 'mixed' })
  list(@CurrentStaff() staff: StaffContext) {
    return this.subs.listPlanTypes(staff);
  }

  @Post()
  @RequirePermission('plan.manage', { scope: 'mixed' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreatePlanTypeDto) {
    return this.subs.createPlanType(staff, dto);
  }

  @Patch(':id')
  @RequirePermission('plan.manage', { scope: 'mixed' })
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanTypeDto) {
    return this.subs.updatePlanType(staff, id, dto);
  }
}

@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly subs: SubscriptionsService,
    private readonly transfers: SubscriptionTransferService,
    private readonly cancelRequests: SubscriptionCancelRequestsService,
    private readonly changes: SubscriptionChangeService,
  ) {}

  @Get()
  @RequirePermission('member.read', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query() query: SubscriptionRegisterQueryDto): Promise<SubscriptionRegisterResponse> {
    return this.subs.listRegister(staff, query);
  }

  @Post()
  @Idempotent()
  @RequirePermission('subscription.sell', { scope: 'branch' })
  sell(@CurrentStaff() staff: StaffContext, @Body() dto: SellSubscriptionDto): Promise<SubscriptionSaleResponse> {
    return this.subs.sell(staff, dto);
  }

  // MEM-ADD-003: subscriptions ending soon or ended lately, for calls and renewals.
  @Get('expiring')
  @RequirePermission('subscription.expiring.manage', { scope: 'branch' })
  expiring(@CurrentStaff() staff: StaffContext, @Query() query: ExpiringSubscriptionsQueryDto): Promise<ExpiringSubscriptionsResponse> {
    return this.subs.listExpiring(staff, query);
  }

  // SUB-RENEW-01: whether a sale would be a renewal or to a returning customer, and the returning price, for the sell form.
  @Get('sale-quote')
  @RequirePermission('subscription.sell', { scope: 'branch' })
  saleQuote(@CurrentStaff() staff: StaffContext, @Query() query: SaleQuoteQueryDto): Promise<SaleQuoteResponse> {
    return this.subs.saleQuote(staff, query);
  }

  // SUB-RENEW-01: the dashboard card with the subscriptions due for renewal.
  @Get('renewals-summary')
  @RequirePermission('subscription.expiring.manage', { scope: 'branch' })
  renewalsSummary(@CurrentStaff() staff: StaffContext, @Query() query: RenewalsSummaryQueryDto): Promise<RenewalsSummaryResponse> {
    return this.subs.renewalsSummary(staff, query.branchId);
  }

  // SUB-INST-01: the dashboard warning bar for overdue instalments.
  @Get('instalments-summary')
  @RequirePermission('member.finance.read', { scope: 'branch' })
  instalmentsSummary(@CurrentStaff() staff: StaffContext, @Query() query: RenewalsSummaryQueryDto): Promise<InstalmentsSummaryResponse> {
    return this.subs.instalmentsSummary(staff, query.branchId);
  }

  @Get('stats')
  @RequirePermission('member.read', { scope: 'branch' })
  stats(@CurrentStaff() staff: StaffContext, @Query() query: SubscriptionRegisterQueryDto) {
    return this.subs.registerStats(staff, query);
  }

  // SUB-FREEZE-01: the freeze rules from the subscription settings, for the freeze form.
  @Get('freeze-rules')
  @RequirePermission('subscription.freeze', { scope: 'branch' })
  freezeRules(): Promise<FreezeRulesResponse> {
    return this.subs.freezeRules();
  }

  // SUB-CHANGE-01: the package-change rules from the subscription settings, for the change form.
  @Get('change-rules')
  @RequirePermission('subscription.change', { scope: 'branch' })
  changeRules(): Promise<ChangeRulesResponse> {
    return this.changes.rules();
  }

  // SUB-TRANSFER-01: the transfer rules from the subscription settings, for the transfer form.
  @Get('transfer-rules')
  @RequirePermission('subscription.transfer', { scope: 'branch' })
  transferRules(): Promise<TransferRulesResponse> {
    return this.transfers.rules();
  }

  @Get(':id')
  @RequirePermission('member.finance.read', { scope: 'branch' })
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<SubscriptionResponse> {
    return this.subs.get(staff, id);
  }

  // SUB-INST-01: the instalments of a sale on instalments, with what is paid of each.
  @Get(':id/instalments')
  @RequirePermission('member.finance.read', { scope: 'branch' })
  instalments(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<InstalmentScheduleResponse> {
    return this.subs.instalmentSchedule(staff, id);
  }

  // SUB-INST-01: new dates and amounts for the instalments not yet paid.
  @Put(':id/instalments')
  @Idempotent()
  @RequirePermission('subscription.instalment.reschedule', { scope: 'branch' })
  rescheduleInstalments(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RescheduleInstalmentsDto): Promise<InstalmentScheduleResponse> {
    return this.subs.rescheduleInstalments(staff, id, dto);
  }

  @Post(':id/freeze')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.freeze', { scope: 'branch' })
  freeze(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FreezeDto): Promise<SubscriptionResponse> {
    return this.subs.freeze(staff, id, dto);
  }

  @Post(':id/unfreeze')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.freeze', { scope: 'branch' })
  unfreeze(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<SubscriptionResponse> {
    return this.subs.unfreeze(staff, id);
  }

  // SUB-TRANSFER-01: move what is left of the subscription to another member.
  @Post(':id/transfer')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('subscription.transfer', { scope: 'branch' })
  transfer(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TransferSubscriptionDto): Promise<SubscriptionTransferResponse> {
    return this.transfers.transfer(staff, id, dto);
  }

  // SUB-TRANSFER-02: ask for a transfer while the subscription settings require approval.
  @Post(':id/transfer-requests')
  @Idempotent()
  @RequirePermission('subscription.transfer', { scope: 'branch' })
  requestTransfer(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TransferSubscriptionDto): Promise<TransferRequestResponse> {
    return this.transfers.request(staff, id, dto);
  }

  // The step decides the permission (first or final approval), so the service checks it in the request's branch.
  @Post('transfer-requests/:requestId/approve')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  approveTransferRequest(@CurrentStaff() staff: StaffContext, @Param('requestId', ParseUUIDPipe) requestId: string): Promise<TransferRequestResponse> {
    return this.transfers.approve(staff, requestId);
  }

  @Post('transfer-requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  rejectTransferRequest(@CurrentStaff() staff: StaffContext, @Param('requestId', ParseUUIDPipe) requestId: string, @Body() dto: RejectTransferRequestDto): Promise<TransferRequestResponse> {
    return this.transfers.reject(staff, requestId, dto.note);
  }

  // The requester takes the request back, or a final approver closes it.
  @Post('transfer-requests/:requestId/cancel')
  @HttpCode(HttpStatus.OK)
  cancelTransferRequest(@CurrentStaff() staff: StaffContext, @Param('requestId', ParseUUIDPipe) requestId: string): Promise<TransferRequestResponse> {
    return this.transfers.cancel(staff, requestId);
  }

  // SUB-CHANGE-01: what an upgrade or downgrade to this package would cost, and the rules it breaks.
  @Get(':id/change-quote')
  @RequirePermission('subscription.change', { scope: 'branch' })
  changeQuote(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Query() query: ChangeQuoteQueryDto): Promise<ChangeQuoteResponse> {
    return this.changes.quote(staff, id, query.planId);
  }

  // SUB-CHANGE-01: upgrade or downgrade to another package.
  @Post(':id/change')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('subscription.change', { scope: 'branch' })
  change(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeSubscriptionDto): Promise<SubscriptionChangeResponse> {
    return this.changes.change(staff, id, dto);
  }

  // SUB-CANCEL-01: what cancelling would credit back and charge, and the rules it breaks.
  @Get(':id/cancel-quote')
  @RequirePermission('subscription.cancel', { scope: 'branch' })
  cancelQuote(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<CancelQuoteResponse> {
    return this.subs.cancelQuote(staff, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.cancel', { scope: 'branch' })
  cancel(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto): Promise<SubscriptionCancelResponse> {
    return this.subs.cancel(staff, id, dto);
  }

  // SUB-CANCEL-02: ask for a cancellation while the subscription settings require approval.
  @Post(':id/cancel-requests')
  @Idempotent()
  @RequirePermission('subscription.cancel', { scope: 'branch' })
  requestCancel(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto): Promise<CancelRequestResponse> {
    return this.cancelRequests.request(staff, id, dto);
  }

  // The step decides the permission (first or final approval), so the service checks it in the request's branch.
  @Post('cancel-requests/:requestId/approve')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  approveCancelRequest(@CurrentStaff() staff: StaffContext, @Param('requestId', ParseUUIDPipe) requestId: string): Promise<CancelRequestResponse> {
    return this.cancelRequests.approve(staff, requestId);
  }

  @Post('cancel-requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  rejectCancelRequest(@CurrentStaff() staff: StaffContext, @Param('requestId', ParseUUIDPipe) requestId: string, @Body() dto: RejectCancelRequestDto): Promise<CancelRequestResponse> {
    return this.cancelRequests.reject(staff, requestId, dto.note);
  }

  // The requester takes the request back, or a final approver closes it.
  @Post('cancel-requests/:requestId/withdraw')
  @HttpCode(HttpStatus.OK)
  withdrawCancelRequest(@CurrentStaff() staff: StaffContext, @Param('requestId', ParseUUIDPipe) requestId: string): Promise<CancelRequestResponse> {
    return this.cancelRequests.withdraw(staff, requestId);
  }

  // MEM-ADD-003: trainer, source, preferences, note, and the start date before first use.
  @Patch(':id')
  @RequirePermission('subscription.edit', { scope: 'branch' })
  edit(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EditSubscriptionDto): Promise<SubscriptionResponse> {
    return this.subs.edit(staff, id, dto);
  }

  @Post(':id/seller')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.seller.update', { scope: 'branch' })
  updateSeller(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSellerDto): Promise<SubscriptionResponse> {
    return this.subs.updateSeller(staff, id, dto);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.activation', { scope: 'branch' })
  suspend(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SuspendSubscriptionDto): Promise<SubscriptionResponse> {
    return this.subs.suspend(staff, id, dto.reason);
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription.activation', { scope: 'branch' })
  resume(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<SubscriptionResponse> {
    return this.subs.resume(staff, id);
  }
}
