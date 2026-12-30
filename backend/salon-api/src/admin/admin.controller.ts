import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, SuperAdmin } from '../access/access.decorators.js';
import { PageQuery } from '../common/api/pagination.js';
import { ApiEnvelope } from '../common/api/response.js';
import { AdminBillingService } from './admin-billing.service.js';
import { AdminOverviewService } from './admin-overview.service.js';
import { AdminTenantsService } from './admin-tenants.service.js';
import {
  AdminAuditPageDto,
  AdminAuditQuery,
  AdminInvoiceDto,
  AdminInvoicePageDto,
  AdminPlanDto,
  AdminTenantDetailsDto,
  AdminTenantPageDto,
  DashboardDto,
  PaymentQuery,
  RecordPaymentDto,
  RequiredReasonDto,
  SavePlanDto,
  SetSubscriptionDto,
  SettingsDto,
  TenantQuery,
} from './admin.dto.js';

/** The platform's own console. It never returns a salon's customers or appointments. */
@ApiTags('admin')
@Controller('admin')
@SuperAdmin()
export class AdminController {
  constructor(
    private readonly overview: AdminOverviewService,
    private readonly tenants: AdminTenantsService,
    private readonly billing: AdminBillingService,
  ) {}

  @Get('dashboard')
  @ApiEnvelope(DashboardDto)
  dashboard(): Promise<DashboardDto> {
    return this.overview.dashboard();
  }

  @Get('audit-logs')
  @ApiEnvelope(AdminAuditPageDto)
  auditLogs(@Query() query: AdminAuditQuery): Promise<AdminAuditPageDto> {
    return this.overview.auditLogs(query);
  }

  @Get('tenants')
  @ApiEnvelope(AdminTenantPageDto)
  list(@Query() query: TenantQuery): Promise<AdminTenantPageDto> {
    return this.tenants.list(query);
  }

  @Get('subscriptions')
  @ApiEnvelope(AdminTenantPageDto)
  subscriptions(@Query() query: PageQuery): Promise<AdminTenantPageDto> {
    return this.tenants.subscriptions(query);
  }

  @Get('tenants/:id')
  @ApiEnvelope(AdminTenantDetailsDto)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminTenantDetailsDto> {
    return this.tenants.get(id);
  }

  @Post('tenants/:id/activate')
  @HttpCode(HttpStatus.OK)
  @ApiEnvelope(AdminTenantDetailsDto)
  activate(@Param('id', ParseUUIDPipe) id: string, @CurrentAuth() auth: AuthContext, @Body() { reason }: RequiredReasonDto): Promise<AdminTenantDetailsDto> {
    return this.tenants.setStatus(id, auth.userId, 'ACTIVE', reason);
  }

  @Post('tenants/:id/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiEnvelope(AdminTenantDetailsDto)
  suspend(@Param('id', ParseUUIDPipe) id: string, @CurrentAuth() auth: AuthContext, @Body() { reason }: RequiredReasonDto): Promise<AdminTenantDetailsDto> {
    return this.tenants.setStatus(id, auth.userId, 'SUSPENDED', reason);
  }

  @Post('tenants/:id/deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiEnvelope(AdminTenantDetailsDto)
  deactivate(@Param('id', ParseUUIDPipe) id: string, @CurrentAuth() auth: AuthContext, @Body() { reason }: RequiredReasonDto): Promise<AdminTenantDetailsDto> {
    return this.tenants.setStatus(id, auth.userId, 'DEACTIVATED', reason);
  }

  @Put('tenants/:id/subscription')
  @ApiEnvelope(AdminTenantDetailsDto)
  setSubscription(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SetSubscriptionDto,
  ): Promise<AdminTenantDetailsDto> {
    return this.tenants.setSubscription(id, auth.userId, dto);
  }

  @Get('plans')
  @ApiEnvelope([AdminPlanDto])
  plans(): Promise<AdminPlanDto[]> {
    return this.billing.plans();
  }

  @Post('plans')
  @ApiEnvelope(AdminPlanDto, HttpStatus.CREATED)
  createPlan(@CurrentAuth() auth: AuthContext, @Body() dto: SavePlanDto): Promise<AdminPlanDto> {
    return this.billing.createPlan(auth.userId, dto);
  }

  @Put('plans/:id')
  @ApiEnvelope(AdminPlanDto)
  updatePlan(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SavePlanDto): Promise<AdminPlanDto> {
    return this.billing.updatePlan(auth.userId, id, dto);
  }

  /** Invoices, with their payments. */
  @Get('payments')
  @ApiEnvelope(AdminInvoicePageDto)
  invoices(@Query() query: PaymentQuery): Promise<AdminInvoicePageDto> {
    return this.billing.invoices(query);
  }

  /** After the money has arrived. Starts or extends the plan. */
  @Post('invoices/:id/pay')
  @HttpCode(HttpStatus.OK)
  @ApiEnvelope(AdminInvoiceDto)
  recordPayment(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() { reference }: RecordPaymentDto): Promise<AdminInvoiceDto> {
    return this.billing.recordPayment(auth.userId, id, reference);
  }

  @Post('invoices/:id/void')
  @HttpCode(HttpStatus.OK)
  @ApiEnvelope(AdminInvoiceDto)
  voidInvoice(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: RequiredReasonDto): Promise<AdminInvoiceDto> {
    return this.billing.voidInvoice(auth.userId, id, reason);
  }

  @Get('settings')
  @ApiEnvelope(SettingsDto)
  settings(): Promise<SettingsDto> {
    return this.billing.settings();
  }

  @Put('settings')
  @ApiEnvelope(SettingsDto)
  saveSettings(@CurrentAuth() auth: AuthContext, @Body() dto: SettingsDto): Promise<SettingsDto> {
    return this.billing.saveSettings(auth.userId, dto);
  }
}
