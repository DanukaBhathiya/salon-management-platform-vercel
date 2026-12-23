import { Body, Controller, Delete, Get, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { PageQuery } from '../common/api/pagination.js';
import { ApiEnvelope } from '../common/api/response.js';
import { BranchDto, BranchPageDto, SaveBranchDto } from './branch.dto.js';
import { BranchesService } from './branches.service.js';

@ApiTags('branches')
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  @RequirePermission('branch:read')
  @ApiEnvelope(BranchPageDto)
  list(@CurrentTenant() tenant: TenantContext, @Query() query: PageQuery): Promise<BranchPageDto> {
    return this.branches.list(tenant, query);
  }

  @Get(':id')
  @RequirePermission('branch:read')
  @ApiEnvelope(BranchDto)
  get(@CurrentTenant() tenant: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<BranchDto> {
    return this.branches.get(tenant, id);
  }

  @Post()
  @RequirePermission('branch:manage')
  @ApiEnvelope(BranchDto, HttpStatus.CREATED)
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SaveBranchDto,
  ): Promise<BranchDto> {
    return this.branches.create(tenant, auth.userId, dto);
  }

  @Put(':id')
  @RequirePermission('branch:manage')
  @ApiEnvelope(BranchDto)
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveBranchDto,
  ): Promise<BranchDto> {
    return this.branches.update(tenant, auth.userId, id, dto);
  }

  /** Archives the record. It stays in the database for historical appointments. */
  @Delete(':id')
  @RequirePermission('branch:manage')
  @ApiEnvelope()
  archive(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.branches.archive(tenant, auth.userId, id);
  }
}
