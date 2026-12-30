import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import { escapeLike } from '../common/text.js';
import { addDays, startOfDate } from '../common/time/zoned-time.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { TenantStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type BillingSettings, loadBillingSettings } from '../subscriptions/billing-settings.js';
import { usageOf } from '../subscriptions/entitlements.js';
import { addDuration, stateOf } from '../subscriptions/state.js';
import { toInvoiceDto } from '../subscriptions/subscription.dto.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { AdminTenantDetailsDto, AdminTenantDto, AdminTenantPageDto, SetSubscriptionDto, TenantQuery } from './admin.dto.js';

const INCLUDE = { subscription: { include: { plan: { select: { name: true } } } } } satisfies Prisma.TenantInclude;
type Row = Prisma.TenantGetPayload<{ include: typeof INCLUDE }>;

const toDto = ({ id, name, status, subscription, createdAt }: Row, { graceDays }: BillingSettings): AdminTenantDto => ({
  id,
  name,
  status,
  planName: subscription!.plan.name,
  subscriptionState: stateOf(subscription!, graceDays),
  endsAt: subscription!.endsAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
});

const OWNER = { status: 'ACTIVE', roles: { some: { role: 'SALON_OWNER' } } } satisfies Prisma.TenantMembershipWhereInput;
const ACTIONS: Record<TenantStatus, string> = {
  ACTIVE: 'platform.tenant_activated',
  SUSPENDED: 'platform.tenant_suspended',
  DEACTIVATED: 'platform.tenant_deactivated',
};
const notFound = () => new ApiException(HttpStatus.NOT_FOUND, 'TENANT_NOT_FOUND', 'The business was not found.');

@Injectable()
export class AdminTenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list({ q, status, ...query }: TenantQuery): Promise<AdminTenantPageDto> {
    const contains = q ? ({ contains: escapeLike(q), mode: 'insensitive' } as const) : undefined;
    const where: Prisma.TenantWhereInput = {
      status,
      ...(contains ? { OR: [{ name: contains }, { memberships: { some: { ...OWNER, user: { email: contains } } } }] } : {}),
    };
    return this.page(where, [{ createdAt: 'desc' }, { id: 'desc' }], query);
  }

  /** Subscriptions with an end, the next one first. */
  subscriptions(query: PageQuery): Promise<AdminTenantPageDto> {
    return this.page({ subscription: { endsAt: { not: null } } }, [{ subscription: { endsAt: 'asc' } }, { id: 'asc' }], query);
  }

  async get(id: string): Promise<AdminTenantDetailsDto> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        ...INCLUDE,
        memberships: { where: OWNER, select: { user: { select: { fullName: true, email: true } } }, orderBy: { createdAt: 'asc' } },
        invoices: { orderBy: { number: 'desc' }, take: 20 },
      },
    });
    if (!tenant) throw notFound();
    const [settings, usage, recentAppointments] = await Promise.all([
      loadBillingSettings(this.prisma),
      usageOf(this.prisma, id),
      this.prisma.appointment.count({ where: { tenantId: id, createdAt: { gte: addDuration(new Date(), -30) } } }),
    ]);
    return {
      ...toDto(tenant, settings),
      planId: tenant.subscription!.planId,
      timezone: tenant.timezone,
      owners: tenant.memberships.map((m) => m.user),
      usage,
      recentAppointments,
      invoices: tenant.invoices.map(toInvoiceDto),
    };
  }

  /** Applies from the next request. All data is kept. */
  async setStatus(id: string, actorUserId: string, status: TenantStatus, reason: string): Promise<AdminTenantDetailsDto> {
    await this.prisma.$transaction(async (tx) => {
      const from = await this.lock(tx, id);
      if (from.status === status) throw new ApiException(HttpStatus.CONFLICT, 'STATUS_UNCHANGED', 'The business already has this status.');
      await tx.tenant.update({ where: { id }, data: { status } });
      await this.record(tx, ACTIONS[status], id, actorUserId, { from: from.status, reason });
    });
    return this.get(id);
  }

  /** For corrections and agreements outside the normal ordering. */
  async setSubscription(id: string, actorUserId: string, { planId, lastDay, reason }: SetSubscriptionDto): Promise<AdminTenantDetailsDto> {
    await this.prisma.$transaction(async (tx) => {
      const { timezone } = await this.lock(tx, id);
      const plan = await tx.plan.findUnique({ where: { id: planId } });
      if (!plan) throw invalidField('planId', 'Choose a plan');
      const endsAt = lastDay && !plan.isDefault ? startOfDate(lastDay, timezone) && startOfDate(addDays(lastDay, 1), timezone) : null;
      if (lastDay && !plan.isDefault && !endsAt) throw invalidField('lastDay', 'Enter a valid date');
      const from = await tx.subscription.findUniqueOrThrow({ where: { tenantId: id }, include: { plan: true } });
      await tx.subscription.update({ where: { tenantId: id }, data: { planId, isTrial: false, endsAt } });
      await this.record(tx, 'platform.subscription_set', id, actorUserId, {
        from: from.plan.name,
        to: plan.name,
        endsAt: endsAt?.toISOString() ?? null,
        reason,
      });
    });
    return this.get(id);
  }

  private async lock(tx: Prisma.TransactionClient, id: string) {
    await lockTenant(tx, id);
    const tenant = await tx.tenant.findUnique({ where: { id } });
    if (!tenant) throw notFound();
    return tenant;
  }

  private async page(
    where: Prisma.TenantWhereInput,
    orderBy: Prisma.TenantOrderByWithRelationInput[],
    { page, pageSize }: PageQuery,
  ): Promise<AdminTenantPageDto> {
    const [settings, rows, total] = await Promise.all([
      loadBillingSettings(this.prisma),
      this.prisma.tenant.findMany({ where, include: INCLUDE, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.tenant.count({ where }),
    ]);
    return { items: rows.map((row) => toDto(row, settings)), page, pageSize, total };
  }

  private record(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string, metadata: Prisma.InputJsonObject) {
    return this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'tenant', targetId: tenantId, metadata });
  }
}
