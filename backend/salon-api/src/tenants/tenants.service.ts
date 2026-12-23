import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthContext, TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateTenantDto, TenantDto, UpdateTenantDto } from './tenant.dto.js';

const SELECT = { id: true, name: true, status: true, timezone: true, currency: true } as const;

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The creator becomes the first owner. */
  async create(auth: AuthContext, dto: CreateTenantDto): Promise<TenantDto> {
    if (!auth.emailVerified) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'EMAIL_NOT_VERIFIED', 'Confirm your email address first.');
    }
    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          ...dto,
          memberships: { create: { userId: auth.userId, roles: { create: { role: 'SALON_OWNER' } } } },
        },
        select: SELECT,
      });
      await this.audit.record(tx, {
        action: 'tenant.created',
        actorUserId: auth.userId,
        tenantId: tenant.id,
        targetType: 'tenant',
        targetId: tenant.id,
      });
      return tenant;
    });
  }

  get({ tenantId }: TenantContext): Promise<TenantDto> {
    return this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: SELECT });
  }

  update({ tenantId }: TenantContext, actorUserId: string, dto: UpdateTenantDto): Promise<TenantDto> {
    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.update({ where: { id: tenantId }, data: { ...dto }, select: SELECT });
      await this.audit.record(tx, {
        action: 'tenant.updated',
        actorUserId,
        tenantId,
        targetType: 'tenant',
        targetId: tenantId,
        metadata: { fields: Object.keys(dto) },
      });
      return tenant;
    });
  }
}
