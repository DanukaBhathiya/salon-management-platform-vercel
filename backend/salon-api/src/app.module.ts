import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AdminModule } from './admin/admin.module.js';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { appConfig } from './config/config.module.js';
import { ApiEnv } from './config/env.js';
import { BranchesModule } from './branches/branches.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { HealthModule } from './health/health.module.js';
import { InvitationsModule } from './invitations/invitations.module.js';
import { MembersModule } from './members/members.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisModule } from './redis/redis.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { SalonModule } from './salon/salon.module.js';
import { ServicesModule } from './services/services.module.js';
import { StorageModule } from './storage/storage.module.js';
import { SubscriptionsModule } from './subscriptions/subscriptions.module.js';
import { TenantsModule } from './tenants/tenants.module.js';

/** HTTP API. Adds jobs but must never register a BullMQ processor: it runs on Vercel Functions. */
@Module({
  imports: [
    appConfig(ApiEnv),
    PrismaModule,
    RedisModule,
    AuditModule,
    StorageModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnv, true>) => ({
        connection: { url: config.get<string>('REDIS_URL'), maxRetriesPerRequest: 1 },
      }),
    }),
    AuthModule,
    TenantsModule,
    MembersModule,
    InvitationsModule,
    EmployeesModule,
    SalonModule,
    BranchesModule,
    ServicesModule,
    AppointmentsModule,
    ReportsModule,
    SubscriptionsModule,
    AdminModule,
    HealthModule,
  ],
})
export class AppModule {}
