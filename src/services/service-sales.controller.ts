import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import { SellFreezeDaysDto } from './bookings.dto';
import { ServiceSalesService, type ServiceSaleResponse } from './service-sales.service';

// SRV-03: selling a freeze-days service on its own raises the subscription's freeze limit (owner's recommendation 4).
@Controller()
export class ServiceSalesController {
  constructor(private readonly sales: ServiceSalesService) {}

  @Post('subscriptions/:id/freeze-days') @Idempotent() @RequirePermission('service.sell', { scope: 'branch' })
  sellFreezeDays(@CurrentStaff() actor: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SellFreezeDaysDto): Promise<ServiceSaleResponse> {
    return this.sales.sellFreezeDays(actor, id, dto);
  }
}
