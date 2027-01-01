import { Module } from '@nestjs/common';
import { AttendanceCalendarController, AttendanceController } from './attendance/attendance.controller';
import { EntrySettingsController } from './attendance/entry-settings.controller';
import { EntrySettingsService } from './attendance/entry-settings.service';
import { AttendanceService } from './attendance/attendance.service';
import { TrainerSessionsController } from './attendance/trainer-sessions.controller';
import { TrainerSessionsService } from './attendance/trainer-sessions.service';
import { AttendanceAnalyticsController } from './attendance/attendance-analytics.controller';
import { AttendanceAnalyticsService } from './attendance/attendance-analytics.service';
import { AuthModule } from './auth/auth.module';
import { EmployeesModule } from './hr/employees.module';
import { StaffTeamsModule } from './hr/teams.module';
import { APP_ENV } from './config/env.module';
import type { AppEnv } from './config/env';
import { CashSessionsController, PaymentsController } from './finance/finance.controller';
import { FinanceService } from './finance/finance.service';
import { FinancialPeriodsController } from './finance/financial-period.controller';
import { FinancialPeriodService } from './finance/financial-period.service';
import { InvoicesController, PaymentAllocationsController } from './finance/invoices.controller';
import { InvoicesService } from './finance/invoices.service';
import { LedgerService } from './finance/ledger.service';
import { PaymentMethodsController } from './finance/payment-methods.controller';
import { PaymentMethodsService } from './finance/payment-methods.service';
import { ImportsController } from './imports/imports.controller';
import { ImportsService } from './imports/imports.service';
import { MemberAppController } from './member-app/member-app.controller';
import { MemberAppService } from './member-app/member-app.service';
import { DisabledOtpSender, LogOtpSender, MemoryOtpSender, OTP_SENDER } from './member-app/otp-sender';
import { LeadAssignService } from './members/lead-assign.service';
import { LeadViewsService } from './members/lead-views.service';
import { LeadsService } from './members/leads.service';
import { LeadsController, MembersController } from './members/members.controller';
import { MemberMergeController } from './members/member-merge.controller';
import { MemberMergeService } from './members/member-merge.service';
import { InviteRatingsController } from './members/invite-ratings.controller';
import { InviteRatingsService } from './members/invite-ratings.service';
import { MemberPointsController } from './members/points.controller';
import { PointRatesController } from './members/point-rates.controller';
import { PointRatesService } from './members/point-rates.service';
import { MemberPointsExpiryService } from './members/points-expiry.service';
import { MemberPointsService } from './members/points.service';
import { MembersService } from './members/members.service';
import { BranchesController, StaffController } from './org/org.controller';
import { OrgService } from './org/org.service';
import { BranchScheduleService } from './org/branch-schedule.service';
import { AuditLogsController, DashboardCardsController, ReasonsReportController, ReportListsController, ReportsController } from './reports/reports.controller';
import { ReasonsReportService } from './reports/reasons-report.service';
import { ReportListsService } from './reports/report-lists.service';
import { DashboardLookService } from './reports/dashboard-look.service';
import { ReportsService } from './reports/reports.service';
import { PlanTypesController, PlansController, SubscriptionsController } from './subscriptions/subscriptions.controller';
import { SubscriptionsService } from './subscriptions/subscriptions.service';
import { TrainersDeskController } from './subscriptions/trainers-desk.controller';
import { TrainersDeskService } from './subscriptions/trainers-desk.service';
import { InstalmentFollowUpsService } from './subscriptions/instalment-follow-ups.service';
import { SubscriptionStartService } from './subscriptions/subscription-start.service';
import { SubscriptionTransferService } from './subscriptions/transfer.service';
import { SubscriptionCancelRequestsService } from './subscriptions/cancel-requests.service';
import { SubscriptionChangeService } from './subscriptions/change.service';
import { EnrollmentsController, SubscriptionSettingsController } from './enrollment/enrollment.controller';
import { FinancialReasonsController } from './subscriptions/financial-reasons.controller';
import { EnrollmentService } from './enrollment/enrollment.service';
import { MemberCareController, MemberFollowUpsController } from './member-care/member-care.controller';
import { MemberCareService } from './member-care/member-care.service';
import { MembershipPoliciesController } from './membership-policies/membership-policies.controller';
import { MembershipPoliciesService } from './membership-policies/membership-policies.service';
import { MembershipPolicyCapabilitiesController } from './membership-policies/membership-policy-capabilities.controller';
import { MembershipPolicyCapabilitiesService } from './membership-policies/membership-policy-capabilities.service';

// Module boundaries: each module owns its tables and is the only writer to them.
// The journal is written only through LedgerService (FinanceModule).

@Module({
  controllers: [CashSessionsController, PaymentsController, InvoicesController, PaymentAllocationsController, FinancialPeriodsController, PaymentMethodsController],
  providers: [LedgerService, InvoicesService, FinanceService, FinancialPeriodService, PaymentMethodsService],
  exports: [LedgerService, InvoicesService, FinanceService, FinancialPeriodService],
})
export class FinanceModule {}

// HR-STAFF-02: the add-staff screen saves the account, its HR profile and its team in one transaction. The HR
// tables are still written only by the HR services, which OrgService calls with its transaction.
@Module({
  imports: [AuthModule, EmployeesModule, StaffTeamsModule],
  controllers: [BranchesController, StaffController],
  providers: [OrgService, BranchScheduleService],
  exports: [BranchScheduleService],
})
export class OrgModule {}

@Module({
  imports: [FinanceModule],
  // MemberMergeController first: GET members/:id would take its paths.
  controllers: [MemberMergeController, MembersController, LeadsController, InviteRatingsController, MemberPointsController, PointRatesController],
  providers: [MembersService, MemberMergeService, LeadsService, LeadAssignService, LeadViewsService, InviteRatingsService, MemberPointsService, MemberPointsExpiryService, PointRatesService],
  exports: [MembersService, LeadsService],
})
export class MembersModule {}

@Module({
  imports: [FinanceModule],
  controllers: [PlansController, PlanTypesController, SubscriptionsController, TrainersDeskController],
  providers: [SubscriptionsService, SubscriptionTransferService, SubscriptionCancelRequestsService, SubscriptionChangeService, InstalmentFollowUpsService, SubscriptionStartService, TrainersDeskService],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}

// MEM-ADD-002: member follow-ups and the sport and health profile.
@Module({
  controllers: [MemberCareController, MemberFollowUpsController],
  providers: [MemberCareService],
  exports: [MemberCareService],
})
export class MemberCareModule {}

// MEM-ADD-001: the add-member flow writes only through MembersService, SubscriptionsService and FinanceService,
// and owns the subscription settings and the add-member drafts.
@Module({
  imports: [FinanceModule, MembersModule, SubscriptionsModule, MemberCareModule],
  controllers: [EnrollmentsController, SubscriptionSettingsController, FinancialReasonsController],
  providers: [EnrollmentService],
})
export class EnrollmentModule {}

@Module({
  controllers: [MembershipPolicyCapabilitiesController, MembershipPoliciesController],
  providers: [MembershipPoliciesService, MembershipPolicyCapabilitiesService],
})
export class MembershipPoliciesModule {}

@Module({
  imports: [FinanceModule, OrgModule],
  controllers: [AttendanceController, AttendanceCalendarController, AttendanceAnalyticsController, EntrySettingsController, TrainerSessionsController],
  providers: [AttendanceService, AttendanceAnalyticsService, EntrySettingsService, TrainerSessionsService],
  exports: [AttendanceService, TrainerSessionsService],
})
export class AttendanceModule {}

@Module({
  imports: [AuthModule, FinanceModule, AttendanceModule],
  controllers: [MemberAppController],
  providers: [
    MemberAppService,
    {
      provide: OTP_SENDER,
      inject: [APP_ENV],
      useFactory: (env: AppEnv) =>
        env.otpSender === 'memory' ? new MemoryOtpSender() : env.otpSender === 'log' ? new LogOtpSender() : new DisabledOtpSender(),
    },
  ],
})
export class MemberAppModule {}

@Module({
  controllers: [ReportsController, ReasonsReportController, ReportListsController, DashboardCardsController, AuditLogsController],
  providers: [ReportsService, ReasonsReportService, ReportListsService, DashboardLookService],
})
export class ReportsModule {}

@Module({
  imports: [FinanceModule],
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
