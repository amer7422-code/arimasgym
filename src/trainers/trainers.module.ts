import { Module } from "@nestjs/common";
import { AttendanceModule } from "../domain.modules";
import { TrainerAccessService } from "./trainer-access.service";
import { TrainerFileController } from "./trainer-file.controller";
import { TrainerFileService } from "./trainer-file.service";
import { TrainerScheduleService } from "./trainer-schedule.service";

// TRN-FILE-01: the trainer's file, schedule and monthly report. This module owns trainer_profiles, trainer_certificates
// and trainer_appointments; a trainer session is recorded only through the attendance module.
@Module({
  imports: [AttendanceModule],
  controllers: [TrainerFileController],
  providers: [TrainerAccessService, TrainerFileService, TrainerScheduleService],
})
export class TrainersModule {}
