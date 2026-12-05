import { Controller, Get, Param, ParseUUIDPipe, Post, Body, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import { InvoicesService } from './invoices.service';
import { ListInvoicesDto } from './invoices.dto';

@Controller('invoices')
@RequirePermission('invoice.read')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListInvoicesDto) {
    return this.invoices.list(staff, query);
  }

  @Get(':id')
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.get(staff, id);
  }
}

@Controller('payment-allocations')
export class PaymentAllocationsController {
  constructor(private readonly invoices: InvoicesService) {}

  @Post(':id/reverse')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('payment.allocate')
  reverse(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.reverseAllocation(staff, id);
  }
}
