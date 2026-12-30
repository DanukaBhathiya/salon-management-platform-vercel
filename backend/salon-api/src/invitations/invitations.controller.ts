import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, CurrentTenant, Public, RequirePermission, SignedIn, type TenantContext } from '../access/access.decorators.js';
import { TokenDto } from '../auth/auth.dto.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { AcceptedInvitationDto, CreateInvitationDto, InvitationDto, InvitationPreviewDto } from './invitation.dto.js';
import { InvitationsService } from './invitations.service.js';

const HOUR = 3600;

@ApiTags('invitations')
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  @RequirePermission('member:manage')
  @ApiEnvelope([InvitationDto])
  list(@CurrentTenant() tenant: TenantContext): Promise<InvitationDto[]> {
    return this.invitations.list(tenant);
  }

  @Post()
  @RequirePermission('member:manage')
  @RateLimit({ by: 'user', limit: 60, windowSeconds: HOUR })
  @ApiEnvelope(InvitationDto, HttpStatus.CREATED)
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateInvitationDto,
  ): Promise<InvitationDto> {
    return this.invitations.create(tenant, auth.userId, dto);
  }

  /** Shows what an invitation link is for. The token is the proof of access. */
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit({ by: 'ip', limit: 60, windowSeconds: HOUR })
  @ApiEnvelope(InvitationPreviewDto)
  preview(@Body() dto: TokenDto): Promise<InvitationPreviewDto> {
    return this.invitations.preview(dto.token);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @SignedIn()
  @RateLimit({ by: 'user', limit: 30, windowSeconds: HOUR })
  @ApiEnvelope(AcceptedInvitationDto)
  accept(@CurrentAuth() auth: AuthContext, @Body() dto: TokenDto): Promise<AcceptedInvitationDto> {
    return this.invitations.accept(auth, dto.token);
  }

  @Post(':id/resend')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('member:manage')
  @RateLimit({ by: 'user', limit: 30, windowSeconds: HOUR })
  @ApiEnvelope(InvitationDto)
  resend(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvitationDto> {
    return this.invitations.resend(tenant, auth.userId, id);
  }

  @Delete(':id')
  @RequirePermission('member:manage')
  @ApiEnvelope()
  revoke(
    @CurrentTenant() tenant: TenantContext,
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.invitations.revoke(tenant, auth.userId, id);
  }
}
