import { Module } from '@nestjs/common';
import { AttendanceController } from './attendance/attendance.controller';
import { AttendanceService } from './attendance/attendance.service';
import { AuthModule } from './auth/auth.module';
import { APP_ENV } from './config/env.module';
import type { AppEnv } from './config/env';
import { CashSessionsController, PaymentsController } from './finance/finance.controller';
import { FinanceService } from './finance/finance.service';
import { InvoicesController, PaymentAllocationsController } from './finance/invoices.controller';
import { InvoicesService } from './finance/invoices.service';
import { LedgerService } from './finance/ledger.service';
import { ImportsController } from './imports/imports.controller';
import { ImportsService } from './imports/imports.service';
import { MemberAppController } from './member-app/member-app.controller';
import { MemberNotificationsController } from './member-app/member-notifications.controller';
import { MemberNotificationsService } from './member-app/member-notifications.service';
import { MemberSubscriptionSoldHandler } from './member-app/member-subscription-sold.handler';
import { OutboxModule } from './events/outbox.module';
import { MemberAppService } from './member-app/member-app.service';
import { DisabledOtpSender, LogOtpSender, MemoryOtpSender, OTP_SENDER } from './member-app/otp-sender';
import { LeadsService } from './members/leads.service';
import { LeadsController, MembersController } from './members/members.controller';
import { MembersService } from './members/members.service';
import { BranchesController, StaffController } from './org/org.controller';
import { OrgService } from './org/org.service';
import { BranchScheduleService } from './org/branch-schedule.service';
import { AuditLogsController, ReportsController } from './reports/reports.controller';
import { ReportsService } from './reports/reports.service';
import { PlansController, SubscriptionsController } from './subscriptions/subscriptions.controller';
import { SubscriptionsService } from './subscriptions/subscriptions.service';

// Module boundaries: each module owns its tables and is the only writer to them.
// The journal is written only through LedgerService (FinanceModule).

@Module({
  controllers: [CashSessionsController, PaymentsController, InvoicesController, PaymentAllocationsController],
  providers: [LedgerService, InvoicesService, FinanceService],
  exports: [LedgerService, InvoicesService],
})
export class FinanceModule {}

@Module({
  imports: [AuthModule],
  controllers: [BranchesController, StaffController],
  providers: [OrgService, BranchScheduleService],
  exports: [BranchScheduleService],
})
export class OrgModule {}

@Module({
  imports: [FinanceModule],
  controllers: [MembersController, LeadsController],
  providers: [MembersService, LeadsService],
})
export class MembersModule {}

@Module({
  imports: [FinanceModule],
  controllers: [PlansController, SubscriptionsController],
  providers: [SubscriptionsService],
})
export class SubscriptionsModule {}

@Module({
  imports: [FinanceModule, OrgModule],
  controllers: [AttendanceController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}

@Module({
  imports: [AuthModule, FinanceModule, AttendanceModule, OutboxModule],
  controllers: [MemberAppController, MemberNotificationsController],
  providers: [
    MemberAppService,
    MemberNotificationsService,
    MemberSubscriptionSoldHandler,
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
  controllers: [ReportsController, AuditLogsController],
  providers: [ReportsService],
})
export class ReportsModule {}

@Module({
  imports: [FinanceModule],
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
