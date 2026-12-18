import { Module } from '@nestjs/common';
import { FinanceModule, MembersModule } from '../domain.modules';
import { ServiceBookingsController, ServiceSpecialistsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import {
  PlanServicesController, ServiceCategoriesController, ServiceSettingsController, ServiceUsesController, ServicesController,
} from './services.controller';
import { MemberBookingsController } from './member-bookings.controller';
import { ServiceSalesController } from './service-sales.controller';
import { ServiceSalesService } from './service-sales.service';
import { ServiceUsesService } from './service-uses.service';
import { ServicesService } from './services.service';

// SRV-01: the services catalog and services included in packages. This module owns the service tables; the sale copies
// a package's inclusions through copyServiceBalances (balances.ts) inside the sale's transaction.
// SRV-02: bookings. Money goes through FinanceModule (invoice, payments, credit notes); walk-ins become leads through
// MembersModule's LeadsService.
@Module({
  imports: [FinanceModule, MembersModule],
  controllers: [
    ServiceSettingsController, ServiceCategoriesController, ServicesController, PlanServicesController, ServiceUsesController,
    ServiceBookingsController, ServiceSpecialistsController, ServiceSalesController, MemberBookingsController,
  ],
  providers: [ServicesService, ServiceUsesService, BookingsService, ServiceSalesService],
  exports: [ServicesService, ServiceUsesService, BookingsService],
})
export class ServicesModule {}
