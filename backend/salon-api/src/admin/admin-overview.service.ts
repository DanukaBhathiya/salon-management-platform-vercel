import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDuration } from '../subscriptions/state.js';
import type { AdminAuditPageDto, AdminAuditQuery, DashboardDto } from './admin.dto.js';

@Injectable()
export class AdminOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(): Promise<DashboardDto> {
    const createdAt = { gte: addDuration(new Date(), -30) };
    const [statuses, newBusinesses, appointments, openInvoices, received, plans] = await Promise.all([
      this.prisma.tenant.groupBy({ by: ['status'], _count: true }),
      this.prisma.tenant.count({ where: { createdAt } }),
      this.prisma.appointment.count({ where: { createdAt } }),
      this.prisma.invoice.count({ where: { status: 'OPEN' } }),
      this.prisma.payment.groupBy({ by: ['currency'], where: { createdAt }, _sum: { amount: true }, orderBy: { currency: 'asc' } }),
      this.prisma.plan.findMany({ select: { name: true, _count: { select: { subscriptions: true } } }, orderBy: { sortOrder: 'asc' } }),
    ]);
    const count = (status: string) => statuses.find((s) => s.status === status)?._count ?? 0;
    return {
      active: count('ACTIVE'),
      suspended: count('SUSPENDED'),
      deactivated: count('DEACTIVATED'),
      newBusinesses,
      appointments,
      openInvoices,
      received: received.map((r) => ({ currency: r.currency, amount: r._sum.amount!.toFixed(2) })),
      plans: plans.map((p) => ({ name: p.name, businesses: p._count.subscriptions })),
    };
  }

  /** Newest first. */
  async auditLogs({ tenantId, page, pageSize }: AdminAuditQuery): Promise<AdminAuditPageDto> {
    const where = { tenantId };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: { actor: { select: { fullName: true } }, tenant: { select: { name: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const items = rows.map(({ id, action, actor, tenant, targetType, targetId, metadata, createdAt }) => ({
      id,
      action,
      actorName: actor?.fullName ?? null,
      tenantName: tenant?.name ?? null,
      targetType,
      targetId,
      metadata,
      createdAt: createdAt.toISOString(),
    }));
    return { items, page, pageSize, total };
  }
}
