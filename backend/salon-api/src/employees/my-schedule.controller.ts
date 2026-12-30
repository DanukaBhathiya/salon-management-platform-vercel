import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { ScheduleDto } from './employee.dto.js';
import { SchedulesService } from './schedules.service.js';

@ApiTags('employees')
@Controller('my-schedule')
export class MyScheduleController {
  constructor(private readonly schedules: SchedulesService) {}

  /** Not found when the signed-in person has no staff profile. */
  @Get()
  @RequirePermission('schedule:read-own')
  @ApiEnvelope(ScheduleDto)
  get(@CurrentTenant() tenant: TenantContext): Promise<ScheduleDto> {
    return this.schedules.getOwn(tenant);
  }
}
