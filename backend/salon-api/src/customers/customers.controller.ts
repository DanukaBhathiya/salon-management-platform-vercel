import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { AppointmentPageDto } from '../appointments/appointment.dto.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { PageQuery } from '../common/api/pagination.js';
import { ApiEnvelope } from '../common/api/response.js';
import { CustomerDetailsDto, CustomerNoteDto, CustomerPageDto, CustomerQuery } from './customer.dto.js';
import { CustomersService } from './customers.service.js';

/** The salon's own customers. "customers/me" is the signed-in person instead. */
@ApiTags('customers')
@Controller('customers')
export class CustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly appointments: AppointmentsService,
  ) {}

  @Get()
  @RequirePermission('customer:read')
  @ApiEnvelope(CustomerPageDto)
  list(@CurrentTenant() tenant: TenantContext, @Query() query: CustomerQuery): Promise<CustomerPageDto> {
    return this.customers.list(tenant, query);
  }

  @Get(':id')
  @RequirePermission('customer:read')
  @ApiEnvelope(CustomerDetailsDto)
  get(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<CustomerDetailsDto> {
    return this.customers.get(tenant, id);
  }

  @Get(':id/appointments')
  @RequirePermission('customer:read')
  @ApiEnvelope(AppointmentPageDto)
  history(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PageQuery,
  ): Promise<AppointmentPageDto> {
    return this.appointments.listForCustomer(tenant, id, query);
  }

  /** Removes the person's details for good. The appointments stay, without a name. */
  @Post(':id/erase')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('customer:erase')
  @ApiEnvelope()
  erase(@CurrentTenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.customers.erase(tenant, auth.userId, id);
  }

  @Put(':id/note')
  @RequirePermission('customer:manage')
  @ApiEnvelope(CustomerDetailsDto)
  setNote(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { note }: CustomerNoteDto,
  ): Promise<CustomerDetailsDto> {
    return this.customers.setNote(tenant, auth.userId, id, note);
  }
}
