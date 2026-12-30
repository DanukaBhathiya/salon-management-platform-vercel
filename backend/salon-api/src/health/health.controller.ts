import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../access/access.decorators.js';
import { RawResponse } from '../common/api/response.js';
import { HealthDto, OperationsDto, ReadinessDto } from './health.dto.js';
import { HealthService } from './health.service.js';

@ApiTags('health')
@Controller('health')
@Public()
@RawResponse()
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Liveness: the process can serve HTTP. Checks no dependencies. */
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: HealthDto })
  live(): HealthDto {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  /** Readiness: PostgreSQL and Redis are reachable. */
  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ReadinessDto })
  @ApiServiceUnavailableResponse({ type: ReadinessDto })
  async ready(@Res({ passthrough: true }) response: Response): Promise<ReadinessDto> {
    const result = await this.health.check();
    if (result.status !== 'ok') response.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }

  /** Background work. Point an uptime monitor here to be told when emails or the worker stop. */
  @Get('operations')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: OperationsDto })
  @ApiServiceUnavailableResponse({ type: OperationsDto })
  async operations(@Res({ passthrough: true }) response: Response): Promise<OperationsDto> {
    const result = await this.health.operations();
    if (result.status !== 'ok') response.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
