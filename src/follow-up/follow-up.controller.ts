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
import { FollowUpReportsService } from "./follow-up-reports.service";
import { FollowUpRunsService } from "./follow-up-runs.service";
import { FollowUpSetupService } from "./follow-up-setup.service";
import {
  ContactLogQueryDto,
  FollowUpPeriodDto,
  FollowUpRunsQueryDto,
  FollowUpSequencesQueryDto,
  FollowUpSettingsQueryDto,
  SaveFollowUpSequenceDto,
  SaveFollowUpSettingsDto,
  SaveFollowUpTemplateDto,
  StartFollowUpRunDto,
} from "./follow-up.dto";
import type {
  ContactLogResponse,
  FollowUpRunResponse,
  FollowUpRunsResponse,
  FollowUpSequenceResponse,
  FollowUpSequencesResponse,
  FollowUpSettingsResponse,
  FollowUpTemplateResponse,
  FollowUpTemplatesResponse,
  OnTimeResponse,
  StageFunnelResponse,
} from "./follow-up.response";

// FOLLOW-UP-01. Recording a contact keeps its own routes: POST /leads/:id/follow-ups for a lead, and
// PATCH /member-follow-ups/:id and POST /members/:memberId/contacts for a member. Where a route here asks for a staff
// account alone, whoever works on leads or on members' follow-ups at the branch may read it, and the service decides what
// they see. No route holds anything of a screen, so a staff app can use them as they are.
@Controller("follow-up")
export class FollowUpController {
  constructor(
    private readonly setup: FollowUpSetupService,
    private readonly people: FollowUpRunsService,
    private readonly reports: FollowUpReportsService,
  ) {}

  // ---------- The log and the reports ----------

  @Get("contacts")
  contacts(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ContactLogQueryDto,
  ): Promise<ContactLogResponse> {
    return this.reports.contacts(actor, q);
  }

  @Get("on-time")
  onTime(
    @CurrentStaff() actor: StaffContext,
    @Query() q: FollowUpPeriodDto,
  ): Promise<OnTimeResponse> {
    return this.reports.onTime(actor, q);
  }

  @Get("funnel")
  @RequirePermission("followup.report.view", { scope: "branch" })
  funnel(
    @CurrentStaff() actor: StaffContext,
    @Query() q: FollowUpPeriodDto,
  ): Promise<StageFunnelResponse> {
    return this.reports.funnel(actor, q);
  }

  // ---------- Ready texts ----------

  @Get("templates")
  templates(
    @CurrentStaff() actor: StaffContext,
  ): Promise<FollowUpTemplatesResponse> {
    return this.setup.templates(actor);
  }

  @Post("templates")
  @RequirePermission("followup.template.manage", { scope: "org" })
  createTemplate(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SaveFollowUpTemplateDto,
  ): Promise<FollowUpTemplateResponse> {
    return this.setup.createTemplate(actor, dto);
  }

  @Post("templates/starters")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("followup.template.manage", { scope: "org" })
  addStarterTemplates(
    @CurrentStaff() actor: StaffContext,
  ): Promise<FollowUpTemplatesResponse> {
    return this.setup.addStarterTemplates(actor);
  }

  @Put("templates/:id")
  @RequirePermission("followup.template.manage", { scope: "org" })
  updateTemplate(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveFollowUpTemplateDto,
  ): Promise<FollowUpTemplateResponse> {
    return this.setup.updateTemplate(actor, id, dto);
  }

  @Delete("templates/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("followup.template.manage", { scope: "org" })
  removeTemplate(@Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.setup.removeTemplate(id);
  }

  // ---------- Steps ----------

  @Get("sequences")
  sequences(
    @CurrentStaff() actor: StaffContext,
    @Query() q: FollowUpSequencesQueryDto,
  ): Promise<FollowUpSequencesResponse> {
    return this.setup.sequences(actor, q);
  }

  @Post("sequences")
  @RequirePermission("followup.settings.manage", { scope: "org" })
  createSequence(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SaveFollowUpSequenceDto,
  ): Promise<FollowUpSequenceResponse> {
    return this.setup.createSequence(actor, dto);
  }

  @Put("sequences/:id")
  @RequirePermission("followup.settings.manage", { scope: "org" })
  updateSequence(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveFollowUpSequenceDto,
  ): Promise<FollowUpSequenceResponse> {
    return this.setup.updateSequence(actor, id, dto);
  }

  @Delete("sequences/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("followup.settings.manage", { scope: "org" })
  removeSequence(@Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.setup.removeSequence(id);
  }

  // ---------- People in the steps ----------

  @Get("runs")
  runs(
    @CurrentStaff() actor: StaffContext,
    @Query() q: FollowUpRunsQueryDto,
  ): Promise<FollowUpRunsResponse> {
    return this.people.list(actor, q);
  }

  @Post("runs")
  start(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: StartFollowUpRunDto,
  ): Promise<FollowUpRunResponse> {
    return this.people.start(actor, dto);
  }

  @Post("runs/:id/stop")
  @HttpCode(HttpStatus.OK)
  stop(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<FollowUpRunResponse> {
    return this.people.stop(actor, id);
  }

  // ---------- Settings ----------

  @Get("settings")
  settings(
    @CurrentStaff() actor: StaffContext,
    @Query() q: FollowUpSettingsQueryDto,
  ): Promise<FollowUpSettingsResponse> {
    return this.setup.settings(actor, q.branchId);
  }

  @Put("settings")
  @RequirePermission("followup.settings.manage", { scope: "org" })
  saveSettings(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SaveFollowUpSettingsDto,
  ): Promise<FollowUpSettingsResponse> {
    return this.setup.saveSettings(actor, dto);
  }
}
