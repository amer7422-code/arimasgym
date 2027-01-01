import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../../auth/decorators";
import type { StaffContext } from "../../auth/staff-scope";
import { Idempotent } from "../../common/idempotency";
import { AnnouncementsService } from "./announcements.service";
import { HiringService } from "./hiring.service";
import { MyRecordsService } from "./my-records.service";
import {
  AcknowledgeWarningDto,
  AddDocumentDto,
  AssignTrainingDto,
  CompleteTrainingDto,
  CreateApplicantDto,
  CreateCourseDto,
  CreateDocumentTypeDto,
  CreateOpeningDto,
  HireApplicantDto,
  IssueWarningDto,
  ListAnnouncementsDto,
  ListApplicantsDto,
  ListAssignmentsDto,
  ListOpeningsDto,
  ListWarningsDto,
  MoveApplicantDto,
  PeopleBranchDto,
  PublishAnnouncementDto,
  RemoveDocumentDto,
  SetApplicantCvDto,
  UpdateApplicantDto,
  UpdateCourseDto,
  UpdateDocumentTypeDto,
  UpdateOpeningDto,
  WithdrawWarningDto,
} from "./people.dto";
import { StaffDocumentsService } from "./staff-documents.service";
import { TrainingService } from "./training.service";
import { WarningsService } from "./warnings.service";

// HR-PEOPLE-09. The routes hold no screen of their own, so a staff app can use them as they are. Steps that make
// something new need an Idempotency-Key, so the same step sent twice happens once.
@Controller("hr/openings")
export class JobOpeningsController {
  constructor(private readonly hiring: HiringService) {}

  @Get()
  @RequirePermission("hr.hiring.read", { scope: "branch" })
  list(@CurrentStaff() actor: StaffContext, @Query() q: ListOpeningsDto) {
    return this.hiring.openings(actor, q);
  }

  @Post()
  @Idempotent()
  @RequirePermission("hr.hiring.manage", { scope: "branch" })
  create(@CurrentStaff() actor: StaffContext, @Body() dto: CreateOpeningDto) {
    return this.hiring.createOpening(actor, dto);
  }

  @Patch(":id")
  @RequirePermission("hr.hiring.manage", { scope: "branch" })
  update(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateOpeningDto,
  ) {
    return this.hiring.updateOpening(actor, id, dto);
  }
}

@Controller("hr/applicants")
export class JobApplicantsController {
  constructor(private readonly hiring: HiringService) {}

  @Get()
  @RequirePermission("hr.hiring.read", { scope: "branch" })
  list(@CurrentStaff() actor: StaffContext, @Query() q: ListApplicantsDto) {
    return this.hiring.applicants(actor, q);
  }

  @Post()
  @Idempotent()
  @RequirePermission("hr.hiring.manage", { scope: "branch" })
  add(@CurrentStaff() actor: StaffContext, @Body() dto: CreateApplicantDto) {
    return this.hiring.addApplicant(actor, dto);
  }

  @Get(":id")
  @RequirePermission("hr.hiring.read", { scope: "branch" })
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.hiring.applicant(actor, id);
  }

  @Patch(":id")
  @RequirePermission("hr.hiring.manage", { scope: "branch" })
  update(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateApplicantDto,
  ) {
    return this.hiring.updateApplicant(actor, id, dto);
  }

  @Get(":id/cv")
  @RequirePermission("hr.hiring.read", { scope: "branch" })
  cv(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.hiring.cv(actor, id);
  }

  @Put(":id/cv")
  @RequirePermission("hr.hiring.manage", { scope: "branch" })
  setCv(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SetApplicantCvDto,
  ) {
    return this.hiring.setCv(actor, id, dto);
  }

  @Post(":id/stage")
  @HttpCode(200)
  @RequirePermission("hr.hiring.manage", { scope: "branch" })
  move(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: MoveApplicantDto,
  ) {
    return this.hiring.move(actor, id, dto);
  }

  @Post(":id/hire")
  @Idempotent()
  @HttpCode(200)
  @RequirePermission("hr.hiring.manage", { scope: "branch" })
  hire(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: HireApplicantDto,
  ) {
    return this.hiring.hire(actor, id, dto);
  }
}

@Controller("hr/document-types")
export class DocumentTypesController {
  constructor(private readonly documents: StaffDocumentsService) {}

  @Get()
  @RequirePermission("hr.documents.read", { scope: "branch" })
  list() {
    return this.documents.types();
  }

  @Post()
  @RequirePermission("hr.documents.manage", { scope: "branch" })
  create(@Body() dto: CreateDocumentTypeDto) {
    return this.documents.createType(dto);
  }

  @Patch(":id")
  @RequirePermission("hr.documents.manage", { scope: "branch" })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentTypeDto,
  ) {
    return this.documents.updateType(id, dto);
  }
}

@Controller("hr/documents")
export class StaffDocumentsController {
  constructor(private readonly documents: StaffDocumentsService) {}

  @Get()
  @RequirePermission("hr.documents.read", { scope: "branch" })
  overview(@CurrentStaff() actor: StaffContext, @Query() q: PeopleBranchDto) {
    return this.documents.overview(actor, q.branchId);
  }

  @Post()
  @Idempotent()
  @RequirePermission("hr.documents.manage", { scope: "branch" })
  add(@CurrentStaff() actor: StaffContext, @Body() dto: AddDocumentDto) {
    return this.documents.add(actor, dto);
  }

  @Get(":id/file")
  @RequirePermission("hr.documents.read", { scope: "branch" })
  file(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.documents.file(actor, id);
  }

  @Post(":id/remove")
  @HttpCode(204)
  @RequirePermission("hr.documents.manage", { scope: "branch" })
  remove(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: RemoveDocumentDto,
  ): Promise<void> {
    return this.documents.remove(actor, id, dto);
  }
}

@Controller("hr/warnings")
export class WarningsController {
  constructor(private readonly warnings: WarningsService) {}

  @Get()
  @RequirePermission("hr.warnings.read", { scope: "branch" })
  list(@CurrentStaff() actor: StaffContext, @Query() q: ListWarningsDto) {
    return this.warnings.list(actor, q);
  }

  @Get("staff")
  @RequirePermission("hr.warnings.manage", { scope: "branch" })
  staff(@CurrentStaff() actor: StaffContext, @Query() q: PeopleBranchDto) {
    return this.warnings.staff(actor, q.branchId);
  }

  @Post()
  @Idempotent()
  @RequirePermission("hr.warnings.manage", { scope: "branch" })
  issue(@CurrentStaff() actor: StaffContext, @Body() dto: IssueWarningDto) {
    return this.warnings.issue(actor, dto);
  }

  @Post(":id/withdraw")
  @HttpCode(200)
  @RequirePermission("hr.warnings.manage", { scope: "branch" })
  withdraw(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: WithdrawWarningDto,
  ) {
    return this.warnings.withdraw(actor, id, dto);
  }
}

@Controller("hr/courses")
export class TrainingCoursesController {
  constructor(private readonly training: TrainingService) {}

  @Get()
  @RequirePermission("hr.training.read", { scope: "branch" })
  list() {
    return this.training.courses();
  }

  @Post()
  @RequirePermission("hr.training.manage", { scope: "branch" })
  create(@Body() dto: CreateCourseDto) {
    return this.training.createCourse(dto);
  }

  @Patch(":id")
  @RequirePermission("hr.training.manage", { scope: "branch" })
  update(@Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateCourseDto) {
    return this.training.updateCourse(id, dto);
  }
}

@Controller("hr/training")
export class TrainingController {
  constructor(private readonly training: TrainingService) {}

  @Get()
  @RequirePermission("hr.training.read", { scope: "branch" })
  list(@CurrentStaff() actor: StaffContext, @Query() q: ListAssignmentsDto) {
    return this.training.list(actor, q);
  }

  @Get("staff")
  @RequirePermission("hr.training.manage", { scope: "branch" })
  staff(@CurrentStaff() actor: StaffContext, @Query() q: PeopleBranchDto) {
    return this.training.staff(actor, q.branchId);
  }

  @Post()
  @Idempotent()
  @RequirePermission("hr.training.manage", { scope: "branch" })
  assign(@CurrentStaff() actor: StaffContext, @Body() dto: AssignTrainingDto) {
    return this.training.assign(actor, dto);
  }

  @Post(":id/complete")
  @HttpCode(200)
  @RequirePermission("hr.training.manage", { scope: "branch" })
  complete(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: CompleteTrainingDto,
  ) {
    return this.training.complete(actor, id, dto);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @RequirePermission("hr.training.manage", { scope: "branch" })
  cancel(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.training.cancel(actor, id);
  }
}

@Controller("hr/announcements")
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  @RequirePermission("hr.announcements.manage", { scope: "branch" })
  list(@CurrentStaff() actor: StaffContext, @Query() q: ListAnnouncementsDto) {
    return this.announcements.list(actor, q.branchId, q);
  }

  @Post()
  @Idempotent()
  @RequirePermission("hr.announcements.manage", { scope: "branch" })
  publish(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: PublishAnnouncementDto,
  ) {
    return this.announcements.publish(actor, dto);
  }

  @Get(":id/readers")
  @RequirePermission("hr.announcements.manage", { scope: "branch" })
  readers(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: PeopleBranchDto,
  ) {
    return this.announcements.readers(actor, id, q.branchId);
  }

  @Post(":id/archive")
  @HttpCode(204)
  @RequirePermission("hr.announcements.manage", { scope: "branch" })
  archive(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.announcements.archive(actor, id);
  }
}

// The caller's own records. No permission: any staff account but the kiosk, and only ever its own.
@Controller("hr/my-records")
export class MyRecordsController {
  constructor(
    private readonly records: MyRecordsService,
    private readonly announcements: AnnouncementsService,
    private readonly warnings: WarningsService,
    private readonly training: TrainingService,
  ) {}

  @Get()
  get(@CurrentStaff() actor: StaffContext) {
    return this.records.get(actor);
  }

  @Post("announcements/:id/read")
  @HttpCode(204)
  read(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.announcements.markRead(actor, id);
  }

  @Post("warnings/:id/acknowledge")
  @HttpCode(204)
  acknowledge(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AcknowledgeWarningDto,
  ): Promise<void> {
    return this.warnings.acknowledge(actor, id, dto);
  }

  @Post("training/:id/report")
  @HttpCode(204)
  report(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.training.report(actor, id);
  }
}
