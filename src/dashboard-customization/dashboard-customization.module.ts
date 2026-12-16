import { Module } from '@nestjs/common';
import { DashboardCustomizationController } from './dashboard-customization.controller';
import { DashboardCustomizationService } from './dashboard-customization.service';
import { CounterCustomizationController } from './counter-customization.controller';
import { CounterCustomizationService } from './counter-customization.service';

@Module({
  controllers: [DashboardCustomizationController, CounterCustomizationController],
  providers: [DashboardCustomizationService, CounterCustomizationService],
})
export class DashboardCustomizationModule {}
