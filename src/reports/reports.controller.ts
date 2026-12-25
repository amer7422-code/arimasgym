import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import { assertBranch, branchFilter, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { pageResult, pageWindow, PaginationDto } from '../common/pagination';
import { DashboardLookService } from './dashboard-look.service';
import { ReasonsReportService } from './reasons-report.service';
import { ReportListsService } from './report-lists.service';
import { ReportsService } from './reports.service';
import type {
  AbsentMembersResponse, DashboardCardsResponse, DebtorReportRow, ExpiringSubscriptionReportRow, InstalmentListResponse, MonthlyReportResponse, ReasonsReportResponse, RefundListResponse,
  ReportSummaryResponse, RevenueGlanceResponse, SellerComparisonResponse, SoldSubscriptionsResponse, TrialBalanceReportRow,
} from './reports.response';
import type { AuditLogPageResponse } from './audit.response';

class SummaryQuery {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) from!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) to!: string;
  @IsOptional() @IsUUID() branchId?: string;
}

class MonthlyQuery {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month!: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(['own', 'all']) salesView?: 'own' | 'all';
}

class ExpiringQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(90) days?: number;
  @IsOptional() @IsUUID() branchId?: string;
}

class AbsentQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) days?: number;
  @IsOptional() @IsUUID() branchId?: string;
}

class SellersQuery extends SummaryQuery {
  @IsOptional() @IsIn(['own', 'all']) view?: 'own' | 'all';
}

class BranchQuery {
  @IsOptional() @IsUUID() branchId?: string;
}

class OneBranchQuery {
  @IsUUID() branchId!: string;
}

class AuditQuery extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(60) entity?: string;
  @IsOptional() @IsString() @MaxLength(100) entityId?: string;
  @IsOptional() @IsUUID() branchId?: string;
}

@Controller('reports')
@RequirePermission('report.view', { scope: 'branch' })
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly look: DashboardLookService,
  ) {}

  @Get('summary')
  summary(@CurrentStaff() staff: StaffContext, @Query() q: SummaryQuery): Promise<ReportSummaryResponse> {
    return this.reports.summary(staff, q.from, q.to, q.branchId);
  }

  @Get('monthly')
  monthly(@CurrentStaff() staff: StaffContext, @Query() q: MonthlyQuery): Promise<MonthlyReportResponse> {
    return this.reports.monthly(staff, q.month, q.branchId, q.salesView);
  }

  @Get('expiring')
  expiring(@CurrentStaff() staff: StaffContext, @Query() q: ExpiringQuery): Promise<ExpiringSubscriptionReportRow[]> {
    return this.reports.expiring(staff, q.days ?? 7, q.branchId);
  }

  @Get('debtors')
  debtors(@CurrentStaff() staff: StaffContext, @Query() q: BranchQuery): Promise<DebtorReportRow[]> {
    return this.reports.debtors(staff, q.branchId);
  }

  @Get('trial-balance')
  trialBalance(@CurrentStaff() staff: StaffContext, @Query() q: BranchQuery): Promise<TrialBalanceReportRow[]> {
    return this.reports.trialBalance(staff, q.branchId);
  }

  // DASH-LOOK-01: today, this month and the daily bars of the dashboard's revenue card.
  @Get('revenue-glance')
  revenueGlance(@CurrentStaff() staff: StaffContext, @Query() q: OneBranchQuery): Promise<RevenueGlanceResponse> {
    return this.look.revenueGlance(staff, q.branchId);
  }
}

// SUB-REASONS-02: why money and subscriptions changed in a period, and the fees charged for it.
@Controller('reports/reasons')
@RequirePermission('report.reasons.view', { scope: 'branch' })
export class ReasonsReportController {
  constructor(private readonly reasons: ReasonsReportService) {}

  @Get()
  report(@CurrentStaff() staff: StaffContext, @Query() q: SummaryQuery): Promise<ReasonsReportResponse> {
    return this.reasons.report(staff, q.from, q.to, q.branchId);
  }
}

// REP-LISTS-01: the lists behind the reports. Without a branch: every branch where the staff member holds report.view.
@Controller('reports/lists')
@RequirePermission('report.view', { scope: 'branch' })
export class ReportListsController {
  constructor(private readonly lists: ReportListsService) {}

  @Get('instalments')
  instalments(@CurrentStaff() staff: StaffContext, @Query() q: ExpiringQuery): Promise<InstalmentListResponse> {
    return this.lists.instalments(staff, q.days ?? 30, q.branchId);
  }

  @Get('absent')
  absent(@CurrentStaff() staff: StaffContext, @Query() q: AbsentQuery): Promise<AbsentMembersResponse> {
    return this.lists.absent(staff, q.days ?? 14, q.branchId);
  }

  @Get('refunds')
  refunds(@CurrentStaff() staff: StaffContext, @Query() q: SummaryQuery): Promise<RefundListResponse> {
    return this.lists.refunds(staff, q.from, q.to, q.branchId);
  }

  @Get('sellers')
  sellers(@CurrentStaff() staff: StaffContext, @Query() q: SellersQuery): Promise<SellerComparisonResponse> {
    return this.lists.sellers(staff, q.from, q.to, q.branchId, q.view);
  }

  @Get('subscriptions')
  subscriptions(@CurrentStaff() staff: StaffContext, @Query() q: SummaryQuery): Promise<SoldSubscriptionsResponse> {
    return this.lists.subscriptionsSold(staff, q.from, q.to, q.branchId);
  }
}

// DASH-LOOK-01: any signed-in staff member may ask; each group of numbers is filtered by its own permission in that branch.
@Controller('dashboard-cards')
export class DashboardCardsController {
  constructor(private readonly look: DashboardLookService) {}

  @Get()
  get(@CurrentStaff() staff: StaffContext, @Query() q: OneBranchQuery): Promise<DashboardCardsResponse> {
    return this.look.cards(staff, q.branchId);
  }
}

@Controller('audit-logs')
@RequirePermission('audit.read', { scope: 'branch' })
export class AuditLogsController {
  constructor(private readonly prisma: PrismaService) {}

  // Staff limited to some branches see only rows tied to those branches.
  @Get()
  async list(@CurrentStaff() staff: StaffContext, @Query() q: AuditQuery): Promise<AuditLogPageResponse> {
    if (q.branchId) assertBranch(staff, q.branchId);
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = {
      ...branchFilter(staff),
      ...(q.branchId ? { branchId: q.branchId } : {}),
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
    ]);
    return pageResult(items, total, page, pageSize);
  }
}
