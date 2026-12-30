import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { PublicSalonDto, SalonCardPageDto, SalonSearchQuery } from './salon.dto.js';
import { SalonService } from './salon.service.js';

/** Published salons only. */
@ApiTags('public')
@Controller('public/salons')
export class PublicSalonsController {
  constructor(private readonly salon: SalonService) {}

  @Get()
  @Public()
  @RateLimit({ by: 'ip', limit: 600, windowSeconds: 3600 })
  @ApiEnvelope(SalonCardPageDto)
  search(@Query() query: SalonSearchQuery): Promise<SalonCardPageDto> {
    return this.salon.search(query);
  }

  /** Includes the branches, services and staff that can be booked. */
  @Get(':slug')
  @Public()
  @RateLimit({ by: 'ip', limit: 600, windowSeconds: 3600 })
  @ApiEnvelope(PublicSalonDto)
  get(@Param('slug') slug: string): Promise<PublicSalonDto> {
    return this.salon.published(slug);
  }
}
