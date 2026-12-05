import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import { CloseCashSessionDto, CollectPaymentDto, ListPaymentsDto, OpenCashSessionDto, RefundDto } from './finance.dto';
import { AllocatePaymentDto } from './invoices.dto';
import { FinanceService } from './finance.service';

@Controller('cash-sessions')
@RequirePermission('cash.session')
export class CashSessionsController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query('branchId') branchId?: string, @Query('open') open?: string) {
    return this.finance.listSessions(staff, branchId, open === 'true');
  }

  @Post('open')
  open(@CurrentStaff() staff: StaffContext, @Body() dto: OpenCashSessionDto) {
    return this.finance.openSession(staff, dto);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  close(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseCashSessionDto) {
    return this.finance.closeSession(staff, id, dto);
  }
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly finance: FinanceService) {}

  @Post()
  @Idempotent()
  @RequirePermission('payment.collect')
  collect(@CurrentStaff() staff: StaffContext, @Body() dto: CollectPaymentDto) {
    return this.finance.collect(staff, dto);
  }

  @Get()
  @RequirePermission('payment.collect')
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListPaymentsDto) {
    return this.finance.listPayments(staff, query);
  }

  @Get(':id')
  @RequirePermission('payment.collect')
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.finance.getPayment(staff, id);
  }

  @Post(':id/allocations')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('payment.allocate')
  allocate(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AllocatePaymentDto) {
    return this.finance.allocate(staff, id, dto.invoiceId);
  }

  @Post(':id/refund')
  @Idempotent()
  @RequirePermission('payment.refund')
  refund(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundDto) {
    return this.finance.refund(staff, id, dto);
  }
}
