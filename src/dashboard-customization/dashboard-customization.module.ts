import { Module } from '@nestjs/common';
import { DashboardCustomizationController } from './dashboard-customization.controller';
import { DashboardCustomizationService } from './dashboard-customization.service';

@Module({
  controllers: [DashboardCustomizationController],
  providers: [DashboardCustomizationService],
})
export class DashboardCustomizationModule {}
