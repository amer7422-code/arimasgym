import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { Idempotent } from '../common/idempotency';
import {
  CreateEnrollmentDto,
  EnrollmentOptionsQueryDto,
  EnrollmentQuoteDto,
  ListEnrollmentDraftsDto,
  SaveEnrollmentDraftDto,
  SetPlanChangeDaysDto,
  UpdateEnrollmentDraftDto,
  UpdateSubscriptionSettingsDto,
} from './enrollment.dto';
import { EnrollmentService } from './enrollment.service';
import type {
  EnrollmentDraftDetail,
  EnrollmentDraftSummary,
  EnrollmentOptionsResponse,
  EnrollmentQuoteResponse,
  EnrollmentResponse,
  PlanChangeDaysResponse,
  SubscriptionSettingsResponse,
} from './enrollment.response';

// MEM-ADD-001: the add-member flow. Every route needs member.write in the branch; selling, discounts and
// payments inside it are checked again in the service against subscription.sell, discount.apply,
// discount.unlimited and payment.collect.
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollment: EnrollmentService) {}

  @Get('options')
  @RequirePermission('member.write', { scope: 'branch' })
  options(@CurrentStaff() staff: StaffContext, @Query() query: EnrollmentOptionsQueryDto): Promise<EnrollmentOptionsResponse> {
    return this.enrollment.options(staff, query.branchId);
  }

  @Post('quote')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('member.write', { scope: 'branch' })
  quote(@CurrentStaff() staff: StaffContext, @Body() dto: EnrollmentQuoteDto): Promise<EnrollmentQuoteResponse> {
    return this.enrollment.quote(staff, dto);
  }

  @Post()
  @Idempotent()
  @RequirePermission('member.write', { scope: 'branch' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateEnrollmentDto): Promise<EnrollmentResponse> {
    return this.enrollment.enroll(staff, dto);
  }

  @Get('drafts')
  @RequirePermission('member.write', { scope: 'branch' })
  listDrafts(@CurrentStaff() staff: StaffContext, @Query() query: ListEnrollmentDraftsDto): Promise<EnrollmentDraftSummary[]> {
    return this.enrollment.listDrafts(staff, query.branchId);
  }

  @Post('drafts')
  @RequirePermission('member.write', { scope: 'branch' })
  createDraft(@CurrentStaff() staff: StaffContext, @Body() dto: SaveEnrollmentDraftDto): Promise<EnrollmentDraftDetail> {
    return this.enrollment.createDraft(staff, dto);
  }

  @Get('drafts/:id')
  @RequirePermission('member.write', { scope: 'branch' })
  getDraft(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<EnrollmentDraftDetail> {
    return this.enrollment.getDraft(staff, id);
  }

  @Put('drafts/:id')
  @RequirePermission('member.write', { scope: 'branch' })
  updateDraft(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEnrollmentDraftDto): Promise<EnrollmentDraftDetail> {
    return this.enrollment.updateDraft(staff, id, dto);
  }

  @Delete('drafts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('member.write', { scope: 'branch' })
  async deleteDraft(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.enrollment.deleteDraft(staff, id);
  }
}

@Controller('subscription-settings')
@RequirePermission('subscription.settings.manage', { scope: 'org' })
export class SubscriptionSettingsController {
  constructor(private readonly enrollment: EnrollmentService) {}

  @Get()
  get(@CurrentStaff() staff: StaffContext): Promise<SubscriptionSettingsResponse> {
    return this.enrollment.getSettings(staff);
  }

  @Put()
  update(@CurrentStaff() staff: StaffContext, @Body() dto: UpdateSubscriptionSettingsDto): Promise<SubscriptionSettingsResponse> {
    return this.enrollment.updateSettings(staff, dto);
  }

  // SUB-CHANGE-01: a package's own days for an upgrade or a downgrade after payment, for several packages at once.
  @Put('plan-change-days')
  setPlanChangeDays(@CurrentStaff() staff: StaffContext, @Body() dto: SetPlanChangeDaysDto): Promise<PlanChangeDaysResponse> {
    return this.enrollment.setPlanChangeDays(staff, dto);
  }
}
