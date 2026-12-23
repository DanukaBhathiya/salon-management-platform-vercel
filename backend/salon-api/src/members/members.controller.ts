import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { PageQuery } from '../common/api/pagination.js';
import { ApiEnvelope } from '../common/api/response.js';
import { MemberDto, MemberPageDto, UpdateRolesDto } from './member.dto.js';
import { MembersService } from './members.service.js';

@ApiTags('members')
@Controller('members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @RequirePermission('member:read')
  @ApiEnvelope(MemberPageDto)
  list(@CurrentTenant() tenant: TenantContext, @Query() query: PageQuery): Promise<MemberPageDto> {
    return this.members.list(tenant, query);
  }

  @Put(':id/roles')
  @RequirePermission('member:manage')
  @ApiEnvelope(MemberDto)
  updateRoles(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRolesDto,
  ): Promise<MemberDto> {
    return this.members.updateRoles(tenant, auth.userId, id, dto.roles);
  }

  @Delete(':id')
  @RequirePermission('member:manage')
  @ApiEnvelope()
  remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.members.remove(tenant, auth.userId, id);
  }
}
