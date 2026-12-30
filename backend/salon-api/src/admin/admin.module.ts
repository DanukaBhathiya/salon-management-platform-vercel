import { Module } from '@nestjs/common';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';
import { AdminBillingService } from './admin-billing.service.js';
import { AdminController } from './admin.controller.js';
import { AdminOverviewService } from './admin-overview.service.js';
import { AdminTenantsService } from './admin-tenants.service.js';

@Module({
  imports: [SubscriptionsModule],
  controllers: [AdminController],
  providers: [AdminOverviewService, AdminTenantsService, AdminBillingService],
})
export class AdminModule {}
