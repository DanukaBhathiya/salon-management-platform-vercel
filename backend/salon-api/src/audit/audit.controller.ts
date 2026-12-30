import { Controller, Get, Query } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { CurrentTenant, RequirePermission, type TenantContext } from '../access/access.decorators.js';
import { PageDto, PageQuery } from '../common/api/pagination.js';
import { ApiEnvelope } from '../common/api/response.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Actions by Super Admins start with this. */
export const PLATFORM_ACTION = 'platform.';

export class AuditEntryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'service.updated' }) action!: string;
  @ApiProperty({ nullable: true, type: String }) actorName!: string | null;
  @ApiProperty({ example: 'service' }) targetType!: string;
  @ApiProperty({ format: 'uuid' }) targetId!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class AuditPageDto extends PageDto {
  @ApiProperty({ type: [AuditEntryDto] }) items!: AuditEntryDto[];
}

@ApiTags('audit')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  /** Newest first. */
  @Get()
  @RequirePermission('audit:read')
  @ApiEnvelope(AuditPageDto)
  async list(@CurrentTenant() { tenantId }: TenantContext, @Query() { page, pageSize }: PageQuery): Promise<AuditPageDto> {
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { tenantId },
        include: { actor: { select: { fullName: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where: { tenantId } }),
    ]);
    const items = rows.map(({ id, action, actor, targetType, targetId, createdAt }) => ({
      id,
      action,
      // A salon does not need to know which person at the platform acted.
      actorName: action.startsWith(PLATFORM_ACTION) ? 'Platform support' : (actor?.fullName ?? null),
      targetType,
      targetId,
      createdAt: createdAt.toISOString(),
    }));
    return { items, page, pageSize, total };
  }
}
