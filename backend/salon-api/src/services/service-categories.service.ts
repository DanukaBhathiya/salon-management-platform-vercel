import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { assertUnlimited } from '../access/branch-scope.js';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { ServiceCategoryDto } from './service.dto.js';

const SELECT = { id: true, name: true } as const;
/** A safety limit that lets the list be returned in one response. Not a plan limit. */
const MAX_CATEGORIES = 100;

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, 'CATEGORY_NOT_FOUND', 'The category was not found.');

@Injectable()
export class ServiceCategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list({ tenantId }: TenantContext): Promise<ServiceCategoryDto[]> {
    return this.prisma.serviceCategory.findMany({ where: { tenantId }, select: SELECT, orderBy: { name: 'asc' } });
  }

  create(tenant: TenantContext, actorUserId: string, name: string): Promise<ServiceCategoryDto> {
    return this.change(tenant, actorUserId, 'service_category.created', async (tx, tenantId) => {
      if ((await tx.serviceCategory.count({ where: { tenantId } })) >= MAX_CATEGORIES) {
        throw new ApiException(HttpStatus.CONFLICT, 'TOO_MANY_CATEGORIES', `You can have up to ${MAX_CATEGORIES} categories.`);
      }
      return tx.serviceCategory.create({ data: { tenantId, name }, select: SELECT });
    });
  }

  rename(tenant: TenantContext, actorUserId: string, id: string, name: string): Promise<ServiceCategoryDto> {
    return this.change(tenant, actorUserId, 'service_category.renamed', async (tx, tenantId) => {
      const { count } = await tx.serviceCategory.updateMany({ where: { id, tenantId }, data: { name } });
      if (count === 0) throw notFound();
      return { id, name };
    });
  }

  /** Services in the category are kept, without a category. */
  async remove(tenant: TenantContext, actorUserId: string, id: string): Promise<void> {
    await this.change(tenant, actorUserId, 'service_category.deleted', async (tx, tenantId) => {
      const category = await tx.serviceCategory.findFirst({ where: { id, tenantId }, select: SELECT });
      if (!category) throw notFound();
      await tx.service.updateMany({ where: { tenantId, categoryId: id }, data: { categoryId: null } });
      await tx.serviceCategory.delete({ where: { id } });
      return category;
    });
  }

  private async change(
    tenant: TenantContext,
    actorUserId: string,
    action: string,
    apply: (tx: Prisma.TransactionClient, tenantId: string) => Promise<ServiceCategoryDto>,
  ): Promise<ServiceCategoryDto> {
    const { tenantId } = tenant;
    // Categories are shared by all branches.
    assertUnlimited(tenant);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        const category = await apply(tx, tenantId);
        await this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'service_category', targetId: category.id });
        return category;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException(HttpStatus.CONFLICT, 'CATEGORY_EXISTS', 'You already have a category with this name.', [
          { field: 'name', message: 'You already have a category with this name' },
        ]);
      }
      throw error;
    }
  }
}
