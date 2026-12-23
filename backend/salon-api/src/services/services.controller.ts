import { Body, Controller, Delete, Get, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { PageQuery } from '../common/api/pagination.js';
import { ApiEnvelope } from '../common/api/response.js';
import { ServiceDto, ServicePageDto, SaveServiceDto } from './service.dto.js';
import { ServicesService } from './services.service.js';

@ApiTags('services')
@Controller('services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  @RequirePermission('service:read')
  @ApiEnvelope(ServicePageDto)
  list(@CurrentTenant() tenant: TenantContext, @Query() query: PageQuery): Promise<ServicePageDto> {
    return this.services.list(tenant, query);
  }

  @Get(':id')
  @RequirePermission('service:read')
  @ApiEnvelope(ServiceDto)
  get(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<ServiceDto> {
    return this.services.get(tenant, id);
  }

  @Post()
  @RequirePermission('service:manage')
  @ApiEnvelope(ServiceDto, HttpStatus.CREATED)
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SaveServiceDto,
  ): Promise<ServiceDto> {
    return this.services.create(tenant, auth.userId, dto);
  }

  @Put(':id')
  @RequirePermission('service:manage')
  @ApiEnvelope(ServiceDto)
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveServiceDto,
  ): Promise<ServiceDto> {
    return this.services.update(tenant, auth.userId, id, dto);
  }

  /** Archives the record. It stays in the database for historical appointments. */
  @Delete(':id')
  @RequirePermission('service:manage')
  @ApiEnvelope()
  archive(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.services.archive(tenant, auth.userId, id);
  }
}
