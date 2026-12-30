import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { AppointmentDetailsDto, AppointmentPageDto, AppointmentQuery, AvailabilityDto, AvailabilityQuery, CreateAppointmentDto, NewAvailabilityQuery, ReasonDto, RescheduleDto, StaffNoteDto } from './appointment.dto.js';
import { AppointmentsService } from './appointments.service.js';

/** These send an email. A busy front desk stays far below this. */
const EMAILS_CUSTOMER = { by: 'user', limit: 300, windowSeconds: 3600 } as const;

/** Employees see and update only their own appointments. */
@ApiTags('appointments')
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @RequirePermission('appointment:read')
  @ApiEnvelope(AppointmentPageDto)
  list(@CurrentTenant() tenant: TenantContext, @Query() query: AppointmentQuery): Promise<AppointmentPageDto> {
    return this.appointments.list(tenant, query);
  }

  /** Staff are not bound by the online booking rules, only by schedules and other bookings. */
  @Get('availability')
  @RequirePermission('appointment:manage')
  @ApiEnvelope(AvailabilityDto)
  availability(@CurrentTenant() tenant: TenantContext, @Query() query: NewAvailabilityQuery): Promise<AvailabilityDto> {
    return this.appointments.availability(tenant, query);
  }

  @Post()
  @RequirePermission('appointment:manage')
  @RateLimit(EMAILS_CUSTOMER)
  @ApiEnvelope(AppointmentDetailsDto, HttpStatus.CREATED)
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateAppointmentDto,
  ): Promise<AppointmentDetailsDto> {
    return this.appointments.create(tenant, auth.userId, dto);
  }

  @Get(':id')
  @RequirePermission('appointment:read')
  @ApiEnvelope(AppointmentDetailsDto)
  get(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<AppointmentDetailsDto> {
    return this.appointments.get(tenant, id);
  }

  @Get(':id/availability')
  @RequirePermission('appointment:manage')
  @ApiEnvelope(AvailabilityDto)
  rescheduleAvailability(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AvailabilityQuery,
  ): Promise<AvailabilityDto> {
    return this.appointments.rescheduleAvailability(tenant, id, query);
  }

  @Post(':id/reschedule')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('appointment:manage')
  @RateLimit(EMAILS_CUSTOMER)
  @ApiEnvelope(AppointmentDetailsDto)
  reschedule(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleDto,
  ): Promise<AppointmentDetailsDto> {
    return this.appointments.reschedule(tenant, auth.userId, id, dto);
  }

  @Put(':id/staff-note')
  @RequirePermission('appointment:progress')
  @ApiEnvelope(AppointmentDetailsDto)
  setStaffNote(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { staffNote }: StaffNoteDto,
  ): Promise<AppointmentDetailsDto> {
    return this.appointments.setStaffNote(tenant, id, staffNote);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('appointment:manage')
  @RateLimit(EMAILS_CUSTOMER)
  @ApiEnvelope(AppointmentDetailsDto)
  confirm(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.act(tenant, auth.userId, id, 'confirm');
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('appointment:manage')
  @RateLimit(EMAILS_CUSTOMER)
  @ApiEnvelope(AppointmentDetailsDto)
  cancel(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { reason }: ReasonDto,
  ): Promise<AppointmentDetailsDto> {
    return this.appointments.act(tenant, auth.userId, id, 'cancel', reason);
  }

  @Post(':id/check-in')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('appointment:progress')
  @ApiEnvelope(AppointmentDetailsDto)
  checkIn(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.act(tenant, auth.userId, id, 'check-in');
  }

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('appointment:progress')
  @ApiEnvelope(AppointmentDetailsDto)
  start(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.act(tenant, auth.userId, id, 'start');
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('appointment:progress')
  @ApiEnvelope(AppointmentDetailsDto)
  complete(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.act(tenant, auth.userId, id, 'complete');
  }

  @Post(':id/no-show')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('appointment:progress')
  @ApiEnvelope(AppointmentDetailsDto)
  noShow(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.act(tenant, auth.userId, id, 'no-show');
  }
}
