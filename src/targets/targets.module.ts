import { Module } from "@nestjs/common";
import { TargetsController } from "./targets.controller";
import { TargetsService } from "./targets.service";

// TARGETS-01: monthly sales targets. This module owns sales_targets; what was sold is read from the invoices.
@Module({ controllers: [TargetsController], providers: [TargetsService] })
export class TargetsModule {}
