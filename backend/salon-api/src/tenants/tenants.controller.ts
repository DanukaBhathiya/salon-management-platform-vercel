import { Body, Controller, Get, HttpStatus, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, SignedIn, type TenantContext } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { CreateTenantDto, TenantDto, UpdateTenantDto } from './tenant.dto.js';
import { TenantsService } from './tenants.service.js';

@ApiTags('tenant')
@Controller()
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Post('tenants')
  @SignedIn()
  @RateLimit({ by: 'user', limit: 5, windowSeconds: 3_600 })
  @ApiEnvelope(TenantDto, HttpStatus.CREATED)
  create(@CurrentAuth() auth: AuthContext, @Body() dto: CreateTenantDto): Promise<TenantDto> {
    return this.tenants.create(auth, dto);
  }

  @Get('tenant')
  @RequirePermission('tenant:read')
  @ApiEnvelope(TenantDto)
  get(@CurrentTenant() tenant: TenantContext): Promise<TenantDto> {
    return this.tenants.get(tenant);
  }

  @Patch('tenant')
  @RequirePermission('tenant:update')
  @ApiEnvelope(TenantDto)
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateTenantDto,
  ): Promise<TenantDto> {
    return this.tenants.update(tenant, auth.userId, dto);
  }
}
