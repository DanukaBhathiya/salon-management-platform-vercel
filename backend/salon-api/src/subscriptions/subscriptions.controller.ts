import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { PageQuery } from '../common/api/pagination.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { ChoosePlanDto, InvoicePageDto, SubscriptionDto } from './subscription.dto.js';
import { SubscriptionsService } from './subscriptions.service.js';

const LIMIT = { by: 'user', limit: 20, windowSeconds: 3600 } as const;

/** What a salon pays the platform. Customers never pay for booking. */
@ApiTags('subscription')
@Controller('subscription')
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  @RequirePermission('subscription:manage')
  @ApiEnvelope(SubscriptionDto)
  get(@CurrentTenant() tenant: TenantContext): Promise<SubscriptionDto> {
    return this.subscriptions.get(tenant);
  }

  @Get('invoices')
  @RequirePermission('subscription:manage')
  @ApiEnvelope(InvoicePageDto)
  invoices(@CurrentTenant() tenant: TenantContext, @Query() query: PageQuery): Promise<InvoicePageDto> {
    return this.subscriptions.invoices(tenant, query);
  }

  @Post('trial')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription:manage')
  @RateLimit(LIMIT)
  @ApiEnvelope(SubscriptionDto)
  startTrial(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Body() { planId }: ChoosePlanDto): Promise<SubscriptionDto> {
    return this.subscriptions.startTrial(tenant, auth.userId, planId);
  }

  /** A paid plan creates an invoice, and starts when that is paid. */
  @Post('upgrade')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('subscription:manage')
  @RateLimit(LIMIT)
  @ApiEnvelope(SubscriptionDto)
  choose(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Body() { planId }: ChoosePlanDto): Promise<SubscriptionDto> {
    return this.subscriptions.choose(tenant, auth.userId, planId);
  }
}
