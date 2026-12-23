import { Body, Controller, Delete, Get, HttpStatus, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { SaveServiceCategoryDto, ServiceCategoryDto } from './service.dto.js';
import { ServiceCategoriesService } from './service-categories.service.js';

@ApiTags('services')
@Controller('service-categories')
export class ServiceCategoriesController {
  constructor(private readonly categories: ServiceCategoriesService) {}

  @Get()
  @RequirePermission('service:read')
  @ApiEnvelope([ServiceCategoryDto])
  list(@CurrentTenant() tenant: TenantContext): Promise<ServiceCategoryDto[]> {
    return this.categories.list(tenant);
  }

  @Post()
  @RequirePermission('service:manage')
  @ApiEnvelope(ServiceCategoryDto, HttpStatus.CREATED)
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SaveServiceCategoryDto,
  ): Promise<ServiceCategoryDto> {
    return this.categories.create(tenant, auth.userId, dto.name);
  }

  @Put(':id')
  @RequirePermission('service:manage')
  @ApiEnvelope(ServiceCategoryDto)
  rename(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveServiceCategoryDto,
  ): Promise<ServiceCategoryDto> {
    return this.categories.rename(tenant, auth.userId, id, dto.name);
  }

  /** Services in the category are kept, without a category. */
  @Delete(':id')
  @RequirePermission('service:manage')
  @ApiEnvelope()
  remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.categories.remove(tenant, auth.userId, id);
  }
}
