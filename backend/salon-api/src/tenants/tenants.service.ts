import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthContext, TenantContext } from '../access/access.types.js';
import { assertNoUpcoming } from '../appointments/upcoming.js';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { slugFor } from '../salon/slug.js';
import { defaultPlan } from '../subscriptions/entitlements.js';
import { lockTenant } from './lock-tenant.js';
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
    try {
      return await this.createWithSlug(auth, dto, slugFor(dto.name));
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      // Another salon already has this name.
      return this.createWithSlug(auth, dto, slugFor(dto.name, true));
    }
  }

  private createWithSlug(auth: AuthContext, dto: CreateTenantDto, slug: string): Promise<TenantDto> {
    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          ...dto,
          salon: { create: { slug } },
          subscription: { create: { planId: (await defaultPlan(tx)).id } },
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
      await lockTenant(tx, tenantId);
      if (dto.timezone !== undefined) await this.assertTimezoneMayChange(tx, tenantId, dto.timezone);
      if (dto.currency !== undefined) await this.assertCurrencyMayChange(tx, tenantId, dto.currency);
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

  /** Appointments keep their exact moment, so in a new time zone they would show a different time. */
  private async assertTimezoneMayChange(tx: Prisma.TransactionClient, tenantId: string, timezone: string): Promise<void> {
    const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true } });
    if (tenant.timezone === timezone) return;
    await assertNoUpcoming(tx, { tenantId }, 'The time zone cannot change while there are upcoming appointments.');
  }

  /** Prices are stored as plain amounts, so a new currency would silently change what they mean. */
  private async assertCurrencyMayChange(tx: Prisma.TransactionClient, tenantId: string, currency: string): Promise<void> {
    const tenant = await tx.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { currency: true, _count: { select: { services: true } } },
    });
    if (tenant.currency !== currency && tenant._count.services > 0) {
      throw new ApiException(HttpStatus.CONFLICT, 'CURRENCY_LOCKED', 'The currency cannot change once services have prices.');
    }
  }
}
