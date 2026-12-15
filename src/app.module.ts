import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { EnvModule } from './config/env.module';
import {
  AttendanceModule,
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
    MembershipPoliciesModule,
    AttendanceModule,
    MemberAppModule,
    ReportsModule,
    ImportsModule,
    OutboxModule,
    DashboardCustomizationModule,
    BrandingModule,
    CatalogModule,
    PosModule,
    RolesModule,
    WhatsappModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
