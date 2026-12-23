import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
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
const invalid = (field: string, message: string) =>
  new ApiException(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Check the highlighted fields.', [{ field, message }]);

@Injectable()
export class ServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list({ tenantId }: TenantContext, { page, pageSize }: PageQuery): Promise<ServicePageDto> {
    const where = { tenantId, status: { not: 'ARCHIVED' } } as const;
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

  async get({ tenantId }: TenantContext, id: string): Promise<ServiceDto> {
    const service = await this.prisma.service.findFirst({
      where: { id, tenantId, status: { not: 'ARCHIVED' } },
      include: INCLUDE,
    });
    if (!service) throw notFound();
    return toServiceDto(service);
  }

  create({ tenantId }: TenantContext, actorUserId: string, { branchIds, ...data }: SaveServiceDto): Promise<ServiceDto> {
    return this.save(tenantId, actorUserId, 'service.created', data.categoryId, branchIds, async (tx) => {
      const service = await tx.service.create({ data: { ...data, tenantId } });
      return service.id;
    });
  }

  update(
    { tenantId }: TenantContext,
    actorUserId: string,
    id: string,
    { branchIds, ...data }: SaveServiceDto,
  ): Promise<ServiceDto> {
    return this.save(tenantId, actorUserId, 'service.updated', data.categoryId, branchIds, async (tx) => {
      const { count } = await tx.service.updateMany({ where: { id, tenantId, status: { not: 'ARCHIVED' } }, data });
      if (count === 0) throw notFound();
      return id;
    });
  }

  async archive({ tenantId }: TenantContext, actorUserId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.service.updateMany({
        where: { id, tenantId, status: { not: 'ARCHIVED' } },
        data: { status: 'ARCHIVED' },
      });
      if (count === 0) throw notFound();
      await this.audit.record(tx, {
        action: 'service.archived',
        tenantId,
        actorUserId,
        targetType: 'service',
        targetId: id,
      });
    });
  }

  private save(
    tenantId: string,
    actorUserId: string,
    action: string,
    categoryId: string | null,
    branchIds: string[],
    write: (tx: Prisma.TransactionClient) => Promise<string>,
  ): Promise<ServiceDto> {
    return this.prisma.$transaction(async (tx) => {
      // The currency and the chosen branches must not change while the service is saved.
      await lockTenant(tx, tenantId);
      if (categoryId && !(await tx.serviceCategory.findFirst({ where: { id: categoryId, tenantId } }))) {
        throw invalid('categoryId', 'Choose one of your categories');
      }
      const branches = await tx.branch.count({ where: { id: { in: branchIds }, tenantId, status: { not: 'ARCHIVED' } } });
      if (branches !== branchIds.length) throw invalid('branchIds', 'Choose from your own branches');

      const id = await write(tx);
      await tx.serviceBranch.deleteMany({ where: { tenantId, serviceId: id } });
      await tx.serviceBranch.createMany({ data: branchIds.map((branchId) => ({ tenantId, serviceId: id, branchId })) });
      await this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'service', targetId: id });
      return toServiceDto(await tx.service.findUniqueOrThrow({ where: { id }, include: INCLUDE }));
    });
  }
}
