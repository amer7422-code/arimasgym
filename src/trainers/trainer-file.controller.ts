import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { Idempotent } from "../common/idempotency";
import {
  AppointmentDoneDto,
  AppointmentNoteDto,
  AppointmentReasonDto,
  MoveAppointmentDto,
  PlanAppointmentDto,
  SaveTrainerCertificateDto,
  SaveTrainerProfileDto,
  TrainerFileQueryDto,
  TrainerReportQueryDto,
  TrainerScheduleQueryDto,
} from "./trainer-file.dto";
import type {
  AppointmentResponse,
  MissedAppointmentsResponse,
  PlanAppointmentResponse,
  TrainerCertificateResponse,
  TrainerFileResponse,
  TrainerHoursResponse,
  TrainerReportResponse,
  TrainerScheduleResponse,
  TrainersTodayResponse,
} from "./trainer-file.response";
import { TrainerFileService } from "./trainer-file.service";
import { TrainerScheduleService } from "./trainer-schedule.service";

// TRN-FILE-01. A route without a permission here is open to any signed-in staff account because two kinds of people use
// it: a manager for every trainer of the branch, and a trainer for themselves. The services check which applies. A staff
// app added later uses these routes as they are.
@Controller("trainers")
export class TrainerFileController {
  constructor(
    private readonly files: TrainerFileService,
    private readonly schedule: TrainerScheduleService,
  ) {}

  @Get("schedule")
  scheduleOf(
    @CurrentStaff() staff: StaffContext,
    @Query() q: TrainerScheduleQueryDto,
  ): Promise<TrainerScheduleResponse> {
    return this.schedule.schedule(staff, q.branchId, q.from, q.to, q.trainerId);
  }

  @Get("today")
  today(
    @CurrentStaff() staff: StaffContext,
    @Query() q: TrainerFileQueryDto,
  ): Promise<TrainersTodayResponse> {
    return this.schedule.today(staff, q.branchId);
  }

  @Get("hours")
  hours(
    @CurrentStaff() staff: StaffContext,
    @Query() q: TrainerScheduleQueryDto,
  ): Promise<TrainerHoursResponse> {
    return this.schedule.hours(staff, q.branchId, q.from, q.to, q.trainerId);
  }

  @Get("missed")
  missedList(
    @CurrentStaff() staff: StaffContext,
    @Query() q: TrainerScheduleQueryDto,
  ): Promise<MissedAppointmentsResponse> {
    return this.schedule.missedList(
      staff,
      q.branchId,
      q.from,
      q.to,
      q.trainerId,
    );
  }

  @Get("appointments/member/:memberId")
  @RequirePermission("member.read", { scope: "branch" })
  forMember(
    @CurrentStaff() staff: StaffContext,
    @Param("memberId", ParseUUIDPipe) memberId: string,
    @Query() q: TrainerFileQueryDto,
  ): Promise<AppointmentResponse[]> {
    return this.schedule.forMember(staff, memberId, q.branchId);
  }

  @Post("appointments")
  @Idempotent()
  plan(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: PlanAppointmentDto,
  ): Promise<PlanAppointmentResponse> {
    return this.schedule.plan(staff, dto);
  }

  @Post("appointments/:id/move")
  @HttpCode(HttpStatus.OK)
  move(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: MoveAppointmentDto,
  ): Promise<AppointmentResponse> {
    return this.schedule.move(staff, id, dto);
  }

  @Post("appointments/:id/cancel")
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AppointmentReasonDto,
  ): Promise<AppointmentResponse> {
    return this.schedule.cancel(staff, id, dto);
  }

  @Post("appointments/:id/missed")
  @HttpCode(HttpStatus.OK)
  missed(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AppointmentNoteDto,
  ): Promise<AppointmentResponse> {
    return this.schedule.missed(staff, id, dto);
  }

  // Sent twice, the second one finds the session already done and records nothing.
  @Post("appointments/:id/done")
  @HttpCode(HttpStatus.OK)
  done(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AppointmentDoneDto,
  ): Promise<AppointmentResponse> {
    return this.schedule.done(staff, id, dto);
  }

  @Post("appointments/:id/reopen")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("trainer.schedule.manage", { scope: "branch" })
  reopen(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<AppointmentResponse> {
    return this.schedule.reopen(staff, id);
  }

  @Get(":id/file")
  file(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: TrainerFileQueryDto,
  ): Promise<TrainerFileResponse> {
    return this.files.file(staff, q.branchId, id);
  }

  @Get(":id/report")
  report(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: TrainerReportQueryDto,
  ): Promise<TrainerReportResponse> {
    return this.files.report(staff, q.branchId, id, q.month);
  }

  @Put(":id/profile")
  @RequirePermission("trainer.profile.manage", { scope: "branch" })
  saveProfile(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveTrainerProfileDto,
  ): Promise<TrainerFileResponse["profile"]> {
    return this.files.saveProfile(staff, id, dto);
  }

  @Post(":id/certificates")
  @RequirePermission("trainer.profile.manage", { scope: "branch" })
  addCertificate(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveTrainerCertificateDto,
  ): Promise<TrainerCertificateResponse> {
    return this.files.addCertificate(staff, id, dto);
  }

  @Put(":id/certificates/:certificateId")
  @RequirePermission("trainer.profile.manage", { scope: "branch" })
  updateCertificate(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("certificateId", ParseUUIDPipe) certificateId: string,
    @Body() dto: SaveTrainerCertificateDto,
  ): Promise<TrainerCertificateResponse> {
    return this.files.updateCertificate(staff, id, certificateId, dto);
  }

  @Delete(":id/certificates/:certificateId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("trainer.profile.manage", { scope: "branch" })
  removeCertificate(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("certificateId", ParseUUIDPipe) certificateId: string,
    @Query() q: TrainerFileQueryDto,
  ): Promise<void> {
    return this.files.removeCertificate(staff, id, certificateId, q.branchId);
  }
}
