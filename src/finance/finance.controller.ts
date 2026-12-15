import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import { CloseCashSessionDto, CollectPaymentDto, ListCashSessionsDto, ListPaymentsDto, OpenCashSessionDto, RefundDto } from './finance.dto';
import { AllocatePaymentDto } from './invoices.dto';
import { FinanceService } from './finance.service';
import type { CashSessionPageResponse, CashSessionResponse, PaymentCollectionResponse, PaymentDetailResponse, PaymentPageResponse, PaymentRefundResponse, PaymentAllocationResult } from './finance.response';

@Controller('cash-sessions')
@RequirePermission('cash.session', { scope: 'branch' })
export class CashSessionsController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListCashSessionsDto): Promise<CashSessionPageResponse> {
    return this.finance.listSessions(staff, query);
  }

  @Post('open')
  open(@CurrentStaff() staff: StaffContext, @Body() dto: OpenCashSessionDto): Promise<CashSessionResponse> {
    return this.finance.openSession(staff, dto);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  close(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseCashSessionDto): Promise<CashSessionResponse> {
    return this.finance.closeSession(staff, id, dto);
  }
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly finance: FinanceService) {}

  @Post()
  @Idempotent()
  @RequirePermission('payment.collect', { scope: 'branch' })
  collect(@CurrentStaff() staff: StaffContext, @Body() dto: CollectPaymentDto): Promise<PaymentCollectionResponse> {
    return this.finance.collect(staff, dto);
  }

  @Get()
  @RequirePermission('payment.collect', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListPaymentsDto): Promise<PaymentPageResponse> {
    return this.finance.listPayments(staff, query);
  }

  @Get(':id')
  @RequirePermission('payment.collect', { scope: 'branch' })
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PaymentDetailResponse> {
    return this.finance.getPayment(staff, id);
  }

  @Post(':id/allocations')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('payment.allocate', { scope: 'branch' })
  allocate(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AllocatePaymentDto): Promise<PaymentAllocationResult> {
    return this.finance.allocate(staff, id, dto.invoiceId);
  }

  @Post(':id/refund')
  @Idempotent()
  @RequirePermission('payment.refund', { scope: 'branch' })
  refund(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundDto): Promise<PaymentRefundResponse> {
    return this.finance.refund(staff, id, dto);
  }
}
