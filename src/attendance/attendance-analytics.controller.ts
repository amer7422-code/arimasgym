import { Controller, Get, Query } from '@nestjs/common';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import { AttendanceAnalyticsService, type GenderFilter, type MethodFilter, type ResultFilter, type GroupByFilter } from './attendance-analytics.service';

export class AttendanceAnalyticsQueryDto {
  @IsUUID() branchId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) from!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) to!: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE', 'UNSPECIFIED']) gender?: GenderFilter;
  @IsOptional() @IsIn(['QR', 'MANUAL', 'INVITE']) method?: MethodFilter;
  @IsOptional() @IsIn(['ALLOWED', 'DENIED']) result?: ResultFilter;
  @IsOptional() @IsIn(['DAY', 'WEEK', 'MONTH']) groupBy?: GroupByFilter;
}

export class AttendanceAnalyticsExportQueryDto extends AttendanceAnalyticsQueryDto {
  @IsIn(['CSV', 'EXCEL', 'PDF']) format!: 'CSV' | 'EXCEL' | 'PDF';
}

export class AttendancePeriodComparisonQueryDto extends AttendanceAnalyticsQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) compareFrom!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) compareTo!: string;
}

export class AttendanceBranchComparisonQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) from!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) to!: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE', 'UNSPECIFIED']) gender?: GenderFilter;
  @IsOptional() @IsIn(['QR', 'MANUAL', 'INVITE']) method?: MethodFilter;
  @IsOptional() @IsIn(['ALLOWED', 'DENIED']) result?: ResultFilter;
  @IsOptional() @IsIn(['DAY', 'WEEK', 'MONTH']) groupBy?: GroupByFilter;
}

@Controller('attendance/analytics')
export class AttendanceAnalyticsController {
  constructor(private readonly analytics: AttendanceAnalyticsService) {}

  @Get('period-comparison')
  @RequirePermission('attendance.analytics.read', { scope: 'branch' })
  comparePeriods(@CurrentStaff() staff: StaffContext, @Query() query: AttendancePeriodComparisonQueryDto) {
    return this.analytics.comparePeriods(staff, query);
  }

  @Get('export')
  @RequirePermission('attendance.analytics.read', 'attendance.report.export', { scope: 'branch' })
  exportReport(@CurrentStaff() staff: StaffContext, @Query() query: AttendanceAnalyticsExportQueryDto) {
    return this.analytics.exportReport(staff, query);
  }

  @Get('summary')
  @RequirePermission('attendance.analytics.read', { scope: 'branch' })
  summary(@CurrentStaff() staff: StaffContext, @Query() query: AttendanceAnalyticsQueryDto) {
    return this.analytics.branchReport(staff, query);
  }

  @Get('by-gender')
  @RequirePermission('attendance.analytics.read', { scope: 'branch' })
  async byGender(@CurrentStaff() staff: StaffContext, @Query() query: AttendanceAnalyticsQueryDto) {
    const report = await this.analytics.branchReport(staff, query);
    return { branch: report.branch, period: report.period, privacySuppressed: report.privacySuppressed, genderBasis: report.genderBasis, genderDistribution: report.genderDistribution };
  }

  @Get('trends')
  @RequirePermission('attendance.analytics.read', { scope: 'branch' })
  async trends(@CurrentStaff() staff: StaffContext, @Query() query: AttendanceAnalyticsQueryDto) {
    const report = await this.analytics.branchReport(staff, query);
    return { branch: report.branch, period: report.period, privacySuppressed: report.privacySuppressed, groupBy: report.groupBy, totals: report.totals, trends: report.trends };
  }

  @Get('branches')
  @RequirePermission('attendance.analytics.all_branches', { scope: 'org' })
  branches(@Query() query: AttendanceBranchComparisonQueryDto) {
    return this.analytics.branchComparison(query);
  }
}
