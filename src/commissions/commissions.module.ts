import { Module } from "@nestjs/common";
import { CommissionsController } from "./commissions.controller";
import { CommissionsService } from "./commissions.service";

// COMM-01: commissions on collected money. This module owns commission_rates and reads commission_entries; the entries are
// written while payroll calculates a month (commission-payroll.ts), and paying them is payroll's.
@Module({
  controllers: [CommissionsController],
  providers: [CommissionsService],
})
export class CommissionsModule {}
