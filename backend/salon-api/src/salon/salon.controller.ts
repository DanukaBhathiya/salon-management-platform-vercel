import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, Public, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { ImageDto, StartSalonUploadDto, UploadDto } from '../media/media.dto.js';
import { type FileOwner, MediaService } from '../media/media.service.js';
import { BookingSettingsDto, PublicSalonDto, SalonCategoryDto, SalonProfileDto, UpdateSalonDto } from './salon.dto.js';
import { SalonService } from './salon.service.js';

const SALON_IMAGE: FileOwner = { purposes: ['SALON_LOGO', 'SALON_GALLERY'] };

@ApiTags('salon')
@Controller()
export class SalonController {
  constructor(
    private readonly salon: SalonService,
    private readonly media: MediaService,
  ) {}

  @Get('salon-categories')
  @Public()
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

  @Get('salon/booking-settings')
  @RequirePermission('salon:read')
  @ApiEnvelope(BookingSettingsDto)
  bookingSettings(@CurrentTenant() tenant: TenantContext): Promise<BookingSettingsDto> {
    return this.salon.bookingSettings(tenant);
  }

  /** Applies to new bookings. Existing ones are not changed. */
  @Put('salon/booking-settings')
  @RequirePermission('salon:update')
  @ApiEnvelope(BookingSettingsDto)
  updateBookingSettings(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: BookingSettingsDto,
  ): Promise<BookingSettingsDto> {
    return this.salon.updateBookingSettings(tenant, auth.userId, dto);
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

  /** A new logo replaces the current one once "complete" succeeds. */
  @Post('salon/images')
  @RequirePermission('salon:update')
  @RateLimit({ by: 'user', limit: 120, windowSeconds: 3600 })
  @ApiEnvelope(UploadDto, HttpStatus.CREATED)
  startImage(@CurrentTenant() tenant: TenantContext, @Body() { kind, ...dto }: StartSalonUploadDto): Promise<UploadDto> {
    return this.media.start(tenant, kind === 'LOGO' ? 'SALON_LOGO' : 'SALON_GALLERY', dto);
  }

  @Post('salon/images/:id/complete')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('salon:update')
  @RateLimit({ by: 'user', limit: 120, windowSeconds: 3600 })
  @ApiEnvelope(ImageDto)
  completeImage(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImageDto> {
    return this.media.complete(tenant, auth.userId, id, SALON_IMAGE);
  }

  @Delete('salon/images/:id')
  @RequirePermission('salon:update')
  @ApiEnvelope()
  removeImage(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.media.remove(tenant, auth.userId, id, SALON_IMAGE);
  }
}
