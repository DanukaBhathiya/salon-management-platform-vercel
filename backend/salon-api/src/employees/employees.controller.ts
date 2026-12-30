import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { PageQuery } from '../common/api/pagination.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { ImageDto, StartUploadDto, UploadDto } from '../media/media.dto.js';
import { type FileOwner, MediaService } from '../media/media.service.js';
import { CreateLeaveDto, EmployeeDto, EmployeePageDto, SaveEmployeeDto, SaveScheduleDto, ScheduleDto } from './employee.dto.js';
import { EmployeesService } from './employees.service.js';
import { SchedulesService } from './schedules.service.js';

const photoOf = (employeeId: string): FileOwner => ({ purposes: ['EMPLOYEE_PHOTO'], employeeId });

@ApiTags('employees')
@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly schedules: SchedulesService,
    private readonly media: MediaService,
  ) {}

  @Get()
  @RequirePermission('employee:read')
  @ApiEnvelope(EmployeePageDto)
  list(@CurrentTenant() tenant: TenantContext, @Query() query: PageQuery): Promise<EmployeePageDto> {
    return this.employees.list(tenant, query);
  }

  @Get(':id')
  @RequirePermission('employee:read')
  @ApiEnvelope(EmployeeDto)
  get(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<EmployeeDto> {
    return this.employees.get(tenant, id);
  }

  @Post()
  @RequirePermission('employee:manage')
  @ApiEnvelope(EmployeeDto, HttpStatus.CREATED)
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SaveEmployeeDto,
  ): Promise<EmployeeDto> {
    return this.employees.create(tenant, auth.userId, dto);
  }

  @Put(':id')
  @RequirePermission('employee:manage')
  @ApiEnvelope(EmployeeDto)
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveEmployeeDto,
  ): Promise<EmployeeDto> {
    return this.employees.update(tenant, auth.userId, id, dto);
  }

  /** Archives the record. It stays in the database for historical appointments. */
  @Delete(':id')
  @RequirePermission('employee:manage')
  @ApiEnvelope()
  archive(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.employees.archive(tenant, auth.userId, id);
  }

  @Get(':id/schedule')
  @RequirePermission('employee:read')
  @ApiEnvelope(ScheduleDto)
  schedule(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<ScheduleDto> {
    return this.schedules.get(tenant, id);
  }

  @Put(':id/schedule')
  @RequirePermission('employee:manage')
  @ApiEnvelope(ScheduleDto)
  saveSchedule(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveScheduleDto,
  ): Promise<ScheduleDto> {
    return this.schedules.save(tenant, auth.userId, id, dto);
  }

  @Post(':id/leave')
  @RequirePermission('employee:manage')
  @ApiEnvelope(ScheduleDto, HttpStatus.CREATED)
  addLeave(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateLeaveDto,
  ): Promise<ScheduleDto> {
    return this.schedules.addLeave(tenant, auth.userId, id, dto);
  }

  @Delete(':id/leave/:leaveId')
  @RequirePermission('employee:manage')
  @ApiEnvelope(ScheduleDto)
  removeLeave(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('leaveId', ParseUUIDPipe) leaveId: string,
  ): Promise<ScheduleDto> {
    return this.schedules.removeLeave(tenant, auth.userId, id, leaveId);
  }

  /** Replaces the current photo once "complete" succeeds. */
  @Post(':id/photo')
  @RequirePermission('employee:manage')
  @RateLimit({ by: 'user', limit: 120, windowSeconds: 3600 })
  @ApiEnvelope(UploadDto, HttpStatus.CREATED)
  async startPhoto(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StartUploadDto,
  ): Promise<UploadDto> {
    await this.employees.assertEditable(tenant, id);
    return this.media.start(tenant, 'EMPLOYEE_PHOTO', dto, id);
  }

  @Post(':id/photo/:fileId/complete')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('employee:manage')
  @RateLimit({ by: 'user', limit: 120, windowSeconds: 3600 })
  @ApiEnvelope(ImageDto)
  async completePhoto(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ): Promise<ImageDto> {
    await this.employees.assertEditable(tenant, id);
    return this.media.complete(tenant, auth.userId, fileId, photoOf(id));
  }

  @Delete(':id/photo/:fileId')
  @RequirePermission('employee:manage')
  @ApiEnvelope()
  async removePhoto(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ): Promise<void> {
    await this.employees.assertEditable(tenant, id);
    return this.media.remove(tenant, auth.userId, fileId, photoOf(id));
  }
}
