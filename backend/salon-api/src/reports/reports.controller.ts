import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { AppointmentReportDto, BranchQuery, ReportQuery, RevenueReportDto, SummaryDto } from './report.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  @RequirePermission('report:read')
  @ApiEnvelope(SummaryDto)
  summary(@CurrentTenant() tenant: TenantContext, @Query() { branchId }: BranchQuery): Promise<SummaryDto> {
    return this.reports.summary(tenant, branchId);
  }

  @Get('appointments')
  @RequirePermission('report:read')
  @ApiEnvelope(AppointmentReportDto)
  appointments(@CurrentTenant() tenant: TenantContext, @Query() query: ReportQuery): Promise<AppointmentReportDto> {
    return this.reports.appointments(tenant, query);
  }

  /** Booking values, not money received. */
  @Get('revenue')
  @RequirePermission('report:read')
  @ApiEnvelope(RevenueReportDto)
  revenue(@CurrentTenant() tenant: TenantContext, @Query() query: ReportQuery): Promise<RevenueReportDto> {
    return this.reports.revenue(tenant, query);
  }
}
