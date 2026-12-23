import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import { toBranchDto } from '../branches/branches.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { OnboardingStepDto, PublicSalonDto, SalonCategoryDto, SalonProfileDto, UpdateSalonDto } from './salon.dto.js';

@Injectable()
export class SalonService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  categories(): Promise<SalonCategoryDto[]> {
    return this.prisma.salonCategory.findMany({ select: { code: true, name: true }, orderBy: { sortOrder: 'asc' } });
  }

  profile({ tenantId }: TenantContext): Promise<SalonProfileDto> {
    return this.load(this.prisma, tenantId);
  }

  async update({ tenantId }: TenantContext, actorUserId: string, dto: UpdateSalonDto): Promise<SalonProfileDto> {
    const { name, categories, ...data } = dto;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockTenant(tx, tenantId);
        if ((await tx.salonCategory.count({ where: { code: { in: categories } } })) !== categories.length) {
          throw new ApiException(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Check the highlighted fields.', [
            { field: 'categories', message: 'Choose from the listed categories' },
          ]);
        }
        await tx.tenant.update({ where: { id: tenantId }, data: { name } });
        await tx.salon.update({
          where: { tenantId },
          data: { ...data, categories: { deleteMany: {}, create: categories.map((categoryCode) => ({ categoryCode })) } },
        });
        await this.record(tx, 'salon.updated', tenantId, actorUserId);
        return this.load(tx, tenantId);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException(HttpStatus.CONFLICT, 'SLUG_TAKEN', 'This web address is already in use.', [
          { field: 'slug', message: 'This web address is already in use' },
        ]);
      }
      throw error;
    }
  }

  setPublished({ tenantId }: TenantContext, actorUserId: string, published: boolean): Promise<SalonProfileDto> {
    return this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      const current = await this.load(tx, tenantId);
      if (published === (current.publishedAt !== null)) return current;
      if (published && current.onboarding.some((s) => !s.done)) {
        throw new ApiException(HttpStatus.CONFLICT, 'ONBOARDING_INCOMPLETE', 'Finish the remaining setup steps first.');
      }
      await tx.salon.update({ where: { tenantId }, data: { publishedAt: published ? new Date() : null } });
      await this.record(tx, published ? 'salon.published' : 'salon.unpublished', tenantId, actorUserId);
      return this.load(tx, tenantId);
    });
  }

  /** What customers would see, whether or not the profile is published yet. */
  async preview({ tenantId }: TenantContext): Promise<PublicSalonDto> {
    const { salon, branches, services, ...tenant } = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: {
        name: true,
        timezone: true,
        currency: true,
        salon: { include: { categories: { include: { category: true }, orderBy: { category: { sortOrder: 'asc' } } } } },
        branches: {
          where: { status: 'ACTIVE' },
          include: { openingHours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }] } },
          orderBy: { createdAt: 'asc' },
        },
        services: {
          where: { status: 'ACTIVE', isPublic: true, branches: { some: { branch: { status: 'ACTIVE' } } } },
          include: {
            category: { select: { name: true } },
            branches: { where: { branch: { status: 'ACTIVE' } }, select: { branchId: true } },
          },
          orderBy: { name: 'asc' },
        },
      },
    });
    if (!salon) throw new Error(`Tenant ${tenantId} has no salon`);
    return {
      ...tenant,
      slug: salon.slug,
      description: salon.description,
      phone: salon.phone,
      email: salon.email,
      categories: salon.categories.map((c) => c.category.name),
      branches: branches.map((branch) => {
        const { id, name, address, city, phone, openingHours } = toBranchDto(branch);
        return { id, name, address, city, phone, openingHours };
      }),
      services: services.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        category: s.category?.name ?? null,
        durationMinutes: s.durationMinutes,
        price: s.price.toFixed(2),
        branchIds: s.branches.map((b) => b.branchId),
      })),
    };
  }

  private async load(db: Prisma.TransactionClient, tenantId: string): Promise<SalonProfileDto> {
    const salon = await db.salon.findUniqueOrThrow({
      where: { tenantId },
      include: { tenant: { select: { name: true } }, categories: true },
    });
    const openBranch = { status: 'ACTIVE', openingHours: { some: {} } } as const;
    const branch = await db.branch.findFirst({ where: { tenantId, ...openBranch }, select: { id: true } });
    const service = await db.service.findFirst({
      where: { tenantId, status: 'ACTIVE', isPublic: true, branches: { some: { branch: openBranch } } },
      select: { id: true },
    });
    const onboarding: OnboardingStepDto[] = [
      { step: 'PROFILE', done: Boolean(salon.description && salon.phone) },
      { step: 'CATEGORY', done: salon.categories.length > 0 },
      { step: 'BRANCH', done: branch !== null },
      { step: 'SERVICE', done: service !== null },
    ];
    return {
      name: salon.tenant.name,
      slug: salon.slug,
      description: salon.description,
      phone: salon.phone,
      email: salon.email,
      categories: salon.categories.map((c) => c.categoryCode),
      publishedAt: salon.publishedAt?.toISOString() ?? null,
      onboarding,
    };
  }

  private record(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string): Promise<void> {
    return this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'tenant', targetId: tenantId });
  }
}
