import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { assertMayChange, linkedToVisibleBranch } from '../access/branch-scope.js';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertRoomFor } from '../subscriptions/entitlements.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { SaveServiceDto, ServiceDto, ServicePageDto } from './service.dto.js';

const INCLUDE = {
  tenant: { select: { currency: true } },
  category: { select: { id: true, name: true } },
  branches: { select: { branchId: true } },
} as const;
type ServiceRow = Prisma.ServiceGetPayload<{ include: typeof INCLUDE }>;

export const toServiceDto = (row: ServiceRow): ServiceDto => ({
  id: row.id,
  name: row.name,
  description: row.description,
  category: row.category,
  durationMinutes: row.durationMinutes,
  bufferBeforeMinutes: row.bufferBeforeMinutes,
  bufferAfterMinutes: row.bufferAfterMinutes,
  price: row.price.toFixed(2),
  currency: row.tenant.currency,
  status: row.status,
  isPublic: row.isPublic,
  branchIds: row.branches.map((b) => b.branchId),
});

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, 'SERVICE_NOT_FOUND', 'The service was not found.');

@Injectable()
export class ServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: TenantContext, { page, pageSize }: PageQuery): Promise<ServicePageDto> {
    const where = { tenantId: tenant.tenantId, status: { not: 'ARCHIVED' }, ...linkedToVisibleBranch(tenant) } as const;
    const [rows, total] = await Promise.all([
      this.prisma.service.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.service.count({ where }),
    ]);
    return { items: rows.map(toServiceDto), page, pageSize, total };
  }

  async get(tenant: TenantContext, id: string): Promise<ServiceDto> {
    const service = await this.prisma.service.findFirst({
      where: { id, tenantId: tenant.tenantId, status: { not: 'ARCHIVED' }, ...linkedToVisibleBranch(tenant) },
      include: INCLUDE,
    });
    if (!service) throw notFound();
    return toServiceDto(service);
  }

  create(tenant: TenantContext, actorUserId: string, { branchIds, ...data }: SaveServiceDto): Promise<ServiceDto> {
    const { tenantId } = tenant;
    return this.save(tenant, actorUserId, 'service.created', data.categoryId, branchIds, async (tx) => {
      if (data.status === 'ACTIVE') await assertRoomFor(tx, tenantId, 'service');
      const service = await tx.service.create({ data: { ...data, tenantId } });
      return service.id;
    });
  }

  update(
    tenant: TenantContext,
    actorUserId: string,
    id: string,
    { branchIds, ...data }: SaveServiceDto,
  ): Promise<ServiceDto> {
    return this.save(tenant, actorUserId, 'service.updated', data.categoryId, branchIds, async (tx) => {
      await this.assertEditable(tx, tenant, id);
      if (data.status === 'ACTIVE') await assertRoomFor(tx, tenant.tenantId, 'service', id);
      await tx.service.update({ where: { id }, data });
      return id;
    });
  }

  async archive(tenant: TenantContext, actorUserId: string, id: string): Promise<void> {
    const { tenantId } = tenant;
    await this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      await this.assertEditable(tx, tenant, id);
      await tx.service.update({ where: { id }, data: { status: 'ARCHIVED' } });
      await tx.employeeService.deleteMany({ where: { tenantId, serviceId: id } });
      await this.audit.record(tx, {
        action: 'service.archived',
        tenantId,
        actorUserId,
        targetType: 'service',
        targetId: id,
      });
    });
  }

  private async assertEditable(tx: Prisma.TransactionClient, tenant: TenantContext, id: string): Promise<void> {
    const service = await tx.service.findFirst({
      where: { id, tenantId: tenant.tenantId, status: { not: 'ARCHIVED' }, ...linkedToVisibleBranch(tenant) },
      select: { branches: { select: { branchId: true } } },
    });
    if (!service) throw notFound();
    assertMayChange(
      tenant,
      service.branches.map((b) => b.branchId),
    );
  }

  private save(
    tenant: TenantContext,
    actorUserId: string,
    action: string,
    categoryId: string | null,
    branchIds: string[],
    write: (tx: Prisma.TransactionClient) => Promise<string>,
  ): Promise<ServiceDto> {
    const { tenantId } = tenant;
    assertMayChange(tenant, branchIds);
    return this.prisma.$transaction(async (tx) => {
      // The currency and the chosen branches must not change while the service is saved.
      await lockTenant(tx, tenantId);
      if (categoryId && !(await tx.serviceCategory.findFirst({ where: { id: categoryId, tenantId } }))) {
        throw invalidField('categoryId', 'Choose one of your categories');
      }
      const branches = await tx.branch.count({ where: { id: { in: branchIds }, tenantId, status: { not: 'ARCHIVED' } } });
      if (branches !== branchIds.length) throw invalidField('branchIds', 'Choose from your own branches');

      const id = await write(tx);
      await tx.serviceBranch.deleteMany({ where: { tenantId, serviceId: id } });
      await tx.serviceBranch.createMany({ data: branchIds.map((branchId) => ({ tenantId, serviceId: id, branchId })) });
      await this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'service', targetId: id });
      return toServiceDto(await tx.service.findUniqueOrThrow({ where: { id }, include: INCLUDE }));
    });
  }
}
