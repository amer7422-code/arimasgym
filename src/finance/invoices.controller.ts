import { Controller, Get, Param, ParseUUIDPipe, Post, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import { InvoicesService } from './invoices.service';
import { ListInvoicesDto } from './invoices.dto';
import type { InvoiceDetailResponse, InvoicePageResponse } from './invoices.response';
import type { PaymentAllocationReversalResponse } from './finance.response';

@Controller('invoices')
@RequirePermission('invoice.read', { scope: 'branch' })
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(@CurrentStaff() staff: StaffContext, @Query() query: ListInvoicesDto): Promise<InvoicePageResponse> {
    return this.invoices.list(staff, query);
  }

  @Get(':id')
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<InvoiceDetailResponse> {
    return this.invoices.get(staff, id);
  }
}

@Controller('payment-allocations')
export class PaymentAllocationsController {
  constructor(private readonly invoices: InvoicesService) {}

  @Post(':id/reverse')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermission('payment.allocate', { scope: 'branch' })
  reverse(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<PaymentAllocationReversalResponse> {
    return this.invoices.reverseAllocation(staff, id);
  }
}
