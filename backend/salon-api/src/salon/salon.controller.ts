import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, SignedIn, type TenantContext } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { PublicSalonDto, SalonCategoryDto, SalonProfileDto, UpdateSalonDto } from './salon.dto.js';
import { SalonService } from './salon.service.js';

@ApiTags('salon')
@Controller()
export class SalonController {
  constructor(private readonly salon: SalonService) {}

  @Get('salon-categories')
  @SignedIn()
  @ApiEnvelope([SalonCategoryDto])
  categories(): Promise<SalonCategoryDto[]> {
    return this.salon.categories();
  }

  @Get('salon/profile')
  @RequirePermission('salon:read')
  @ApiEnvelope(SalonProfileDto)
  profile(@CurrentTenant() tenant: TenantContext): Promise<SalonProfileDto> {
    return this.salon.profile(tenant);
  }

  @Put('salon/profile')
  @RequirePermission('salon:update')
  @ApiEnvelope(SalonProfileDto)
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateSalonDto,
  ): Promise<SalonProfileDto> {
    return this.salon.update(tenant, auth.userId, dto);
  }

  /** The profile exactly as customers would see it. */
  @Get('salon/preview')
  @RequirePermission('salon:read')
  @ApiEnvelope(PublicSalonDto)
  preview(@CurrentTenant() tenant: TenantContext): Promise<PublicSalonDto> {
    return this.salon.preview(tenant);
  }

  @Post('salon/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('salon:publish')
  @ApiEnvelope(SalonProfileDto)
  publish(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext): Promise<SalonProfileDto> {
    return this.salon.setPublished(tenant, auth.userId, true);
  }

  @Post('salon/unpublish')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('salon:publish')
  @ApiEnvelope(SalonProfileDto)
  unpublish(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext): Promise<SalonProfileDto> {
    return this.salon.setPublished(tenant, auth.userId, false);
  }
}
