import { Module } from "@nestjs/common";
import { TrainerTargetsController } from "./trainer-targets.controller";
import { TrainerTargetsService } from "./trainer-targets.service";

// TRN-TARGETS-01: trainers' monthly targets. This module owns trainer_targets; trainer_target_bonuses is written only while
// payroll calculates a month (trainer-bonus-payroll.ts).
@Module({
  controllers: [TrainerTargetsController],
  providers: [TrainerTargetsService],
})
export class TrainerTargetsModule {}
