import { Module } from '@nestjs/common';
import {
  PlanServicesController, ServiceCategoriesController, ServiceSettingsController, ServiceUsesController, ServicesController,
} from './services.controller';
import { ServiceUsesService } from './service-uses.service';
import { ServicesService } from './services.service';

// SRV-01: the services catalog and services included in packages. This module owns the service tables; the sale copies
// a package's inclusions through copyServiceBalances (balances.ts) inside the sale's transaction.
@Module({
  controllers: [ServiceSettingsController, ServiceCategoriesController, ServicesController, PlanServicesController, ServiceUsesController],
  providers: [ServicesService, ServiceUsesService],
  exports: [ServicesService, ServiceUsesService],
})
export class ServicesModule {}
