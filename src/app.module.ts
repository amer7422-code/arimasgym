import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { EnvModule } from './config/env.module';
import {
  AttendanceModule,
  EnrollmentModule,
  FinanceModule,
  ImportsModule,
  MemberAppModule,
  MembersModule,
  MembershipPoliciesModule,
  OrgModule,
  ReportsModule,
  SubscriptionsModule,
} from './domain.modules';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { OutboxModule } from './events/outbox.module';
import { DashboardCustomizationModule } from './dashboard-customization/dashboard-customization.module';
import { CatalogModule } from './catalog/catalog.module';
import { PosModule } from './pos/pos.module';
import { RolesModule } from './roles/roles.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { BrandingModule } from './branding/branding.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { EmployeeContractsModule } from './hr/contracts.module';
import { EmployeesModule } from './hr/employees.module';
import { StaffTeamsModule } from './hr/teams.module';
import { StaffShiftsModule } from './hr/shifts.module';
import { LeavesModule } from './hr/leaves.module';
import { ShiftRequestsModule } from './hr/requests/shift-requests.module';
import { PeopleModule } from './hr/people/people.module';
import { FitnessModule } from './fitness/fitness.module';
import { FeedbackModule } from './feedback/feedback.module';
import { TasksModule } from './team-tasks/tasks.module';
import { TrainersModule } from './trainers/trainers.module';
import { TargetsModule } from './targets/targets.module';
import { TrainerTargetsModule } from './trainer-targets/trainer-targets.module';
import { FollowUpModule } from './follow-up/follow-up.module';
import { SalesTeamModule } from './sales-team/sales-team.module';
import { AdvancesModule } from './advances/advances.module';
import { PayExtrasModule } from './pay-extras/pay-extras.module';
import { CommissionsModule } from './commissions/commissions.module';
import { ReviewsModule } from './hr/reviews/reviews.module';
import { PointsModule } from './hr/points/points.module';
import { PayrollModule } from './hr/payroll.module';
import { ExpensesModule } from './finance/expenses.module';
import { AccountingModule } from './accounting/accounting.module';
import { AssetsModule } from './assets/assets.module';
import { BankModule } from './bank/bank.module';
import { BudgetsModule } from './budgets/budgets.module';
import { InvoiceTemplatesModule } from './invoice-templates/invoice-templates.module';
import { OffersModule } from './offers/offers.module';
import { GuidesModule } from './guides/guides.module';
import { PurchasingModule } from './purchasing/purchasing.module';
import { StaffScreensModule } from './hr/staff-screens.module';
import { ScreenLayoutsModule } from './screen-layouts/screen-layouts.module';
import { ServicesModule } from './services/services.module';

@Module({
  imports: [
    EnvModule,
    PrismaModule,
    AuditModule,
    // Default: 300 requests per minute per IP; auth routes set stricter limits.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    AuthModule,
    OrgModule,
    FinanceModule,
    MembersModule,
    SubscriptionsModule,
    EnrollmentModule,
    MembershipPoliciesModule,
    AttendanceModule,
    MemberAppModule,
    ReportsModule,
    ImportsModule,
    OutboxModule,
    DashboardCustomizationModule,
    BrandingModule,
    NotificationsModule,
    ApprovalsModule,
    CatalogModule,
    PosModule,
    RolesModule,
    WhatsappModule,
    EmployeeContractsModule,
    EmployeesModule,
    StaffTeamsModule,
    StaffShiftsModule,
    LeavesModule,
    ShiftRequestsModule,
    PeopleModule,
    PayrollModule,
    ExpensesModule,
    PurchasingModule,
    StaffScreensModule,
    ScreenLayoutsModule,
    ServicesModule,
    FitnessModule,
    FeedbackModule,
    TasksModule,
    TrainersModule,
    TargetsModule,
    TrainerTargetsModule,
    FollowUpModule,
    SalesTeamModule,
    CommissionsModule,
    AdvancesModule,
    PayExtrasModule,
    ReviewsModule,
    PointsModule,
    AccountingModule,
    BankModule,
    AssetsModule,
    BudgetsModule,
    InvoiceTemplatesModule,
    OffersModule,
    GuidesModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
