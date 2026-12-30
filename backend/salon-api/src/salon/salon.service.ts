import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import { toBranchDto } from '../branches/branches.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { BookingSettingsDto, OnboardingStepDto, PublicSalonDto, SalonCardPageDto, SalonCategoryDto, SalonProfileDto, SalonSearchQuery, UpdateSalonDto } from './salon.dto.js';

const SALON_IMAGES = {
  where: { status: 'READY', purpose: { in: ['SALON_LOGO', 'SALON_GALLERY'] } },
  orderBy: { createdAt: 'asc' },
} satisfies Prisma.Tenant$filesArgs;

const BOOKING_SETTINGS = {
  slotMinutes: true,
  minNoticeMinutes: true,
  maxAdvanceDays: true,
  changeNoticeMinutes: true,
  autoConfirm: true,
} as const;

/** Prisma passes these through as wildcards. */
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&');

@Injectable()
export class SalonService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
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

  bookingSettings({ tenantId }: TenantContext): Promise<BookingSettingsDto> {
    return this.prisma.salon.findUniqueOrThrow({ where: { tenantId }, select: BOOKING_SETTINGS });
  }

  updateBookingSettings({ tenantId }: TenantContext, actorUserId: string, dto: BookingSettingsDto): Promise<BookingSettingsDto> {
    return this.prisma.$transaction(async (tx) => {
      // Bookings being made now use either the old rules or the new ones, not a mix.
      await lockTenant(tx, tenantId);
      const saved = await tx.salon.update({ where: { tenantId }, data: { ...dto }, select: BOOKING_SETTINGS });
      await this.audit.record(tx, {
        action: 'salon.booking_settings_updated',
        tenantId,
        actorUserId,
        targetType: 'tenant',
        targetId: tenantId,
        metadata: { ...saved },
      });
      return saved;
    });
  }

  async search({ q, city, category, page, pageSize }: SalonSearchQuery): Promise<SalonCardPageDto> {
    const contains = (text: string) => ({ contains: escapeLike(text), mode: 'insensitive' }) as const;
    const where: Prisma.SalonWhereInput = {
      publishedAt: { not: null },
      ...(category ? { categories: { some: { categoryCode: category } } } : {}),
      tenant: {
        status: 'ACTIVE',
        ...(city ? { branches: { some: { status: 'ACTIVE', city: contains(city) } } } : {}),
        ...(q
          ? {
              OR: [
                { name: contains(q) },
                {
                  services: {
                    some: { name: contains(q), status: 'ACTIVE', isPublic: true, branches: { some: { branch: { status: 'ACTIVE' } } } },
                  },
                },
              ],
            }
          : {}),
      },
    };
    const [rows, total] = await Promise.all([
      this.prisma.salon.findMany({
        where,
        select: {
          slug: true,
          description: true,
          categories: { select: { category: { select: { name: true } } }, orderBy: { category: { sortOrder: 'asc' } } },
          tenant: {
            select: {
              name: true,
              branches: { where: { status: 'ACTIVE' }, select: { city: true }, orderBy: { createdAt: 'asc' } },
              files: { where: { status: 'READY', purpose: 'SALON_LOGO' } },
            },
          },
        },
        orderBy: [{ tenant: { name: 'asc' } }, { slug: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.salon.count({ where }),
    ]);
    const items = rows.map(({ slug, description, categories, tenant }) => ({
      name: tenant.name,
      slug,
      description,
      categories: categories.map((c) => c.category.name),
      cities: [...new Set(tenant.branches.map((b) => b.city))],
      logoUrl: tenant.files[0] ? this.media.urlOf(tenant.files[0]) : null,
    }));
    return { items, page, pageSize, total };
  }

  async published(slug: string): Promise<PublicSalonDto> {
    const salon = await this.prisma.salon.findFirst({
      where: { slug, publishedAt: { not: null }, tenant: { status: 'ACTIVE' } },
      select: { tenantId: true },
    });
    if (!salon) throw new ApiException(HttpStatus.NOT_FOUND, 'SALON_NOT_FOUND', 'The salon was not found.');
    return this.publicView(salon.tenantId);
  }

  /** What customers would see, whether or not the profile is published yet. */
  preview({ tenantId }: TenantContext): Promise<PublicSalonDto> {
    return this.publicView(tenantId);
  }

  private async publicView(tenantId: string): Promise<PublicSalonDto> {
    const { salon, branches, services, employees, files, ...tenant } = await this.prisma.tenant.findUniqueOrThrow({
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
        employees: {
          where: { status: 'ACTIVE', isPublic: true, branches: { some: { branch: { status: 'ACTIVE' } } } },
          include: {
            branches: { where: { branch: { status: 'ACTIVE' } }, select: { branchId: true } },
            services: { where: { service: { status: 'ACTIVE', isPublic: true } }, select: { serviceId: true } },
            files: { where: { status: 'READY' } },
          },
          orderBy: { fullName: 'asc' },
        },
        files: SALON_IMAGES,
      },
    });
    if (!salon) throw new Error(`Tenant ${tenantId} has no salon`);
    const logo = files.find((f) => f.purpose === 'SALON_LOGO');
    return {
      ...tenant,
      slug: salon.slug,
      description: salon.description,
      phone: salon.phone,
      email: salon.email,
      categories: salon.categories.map((c) => c.category.name),
      booking: {
        maxAdvanceDays: salon.maxAdvanceDays,
        changeNoticeMinutes: salon.changeNoticeMinutes,
        autoConfirm: salon.autoConfirm,
      },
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
      staff: employees.map((e) => ({
        id: e.id,
        name: e.fullName,
        jobTitle: e.jobTitle,
        photoUrl: e.files[0] ? this.media.urlOf(e.files[0]) : null,
        branchIds: e.branches.map((b) => b.branchId),
        serviceIds: e.services.map((s) => s.serviceId),
      })),
      logoUrl: logo ? this.media.urlOf(logo) : null,
      galleryUrls: files.filter((f) => f.purpose === 'SALON_GALLERY').map((f) => this.media.urlOf(f)),
    };
  }

  private async load(db: Prisma.TransactionClient, tenantId: string): Promise<SalonProfileDto> {
    const salon = await db.salon.findUniqueOrThrow({
      where: { tenantId },
      include: { tenant: { select: { name: true, files: SALON_IMAGES } }, categories: true },
    });
    const openBranch = { status: 'ACTIVE', openingHours: { some: {} } } as const;
    const branch = await db.branch.findFirst({ where: { tenantId, ...openBranch }, select: { id: true } });
    const service = await db.service.findFirst({
      where: { tenantId, status: 'ACTIVE', isPublic: true, branches: { some: { branch: openBranch } } },
      select: { id: true },
    });
    const staff = await db.employee.findFirst({
      where: {
        tenantId,
        status: 'ACTIVE',
        branches: { some: { branch: openBranch, workingHours: { some: {} } } },
        services: { some: { service: { status: 'ACTIVE', isPublic: true, branches: { some: { branch: openBranch } } } } },
      },
      select: { id: true },
    });
    const toImage = (file: { id: string; objectKey: string }) => ({ id: file.id, url: this.media.urlOf(file) });
    const logo = salon.tenant.files.find((f) => f.purpose === 'SALON_LOGO');
    const onboarding: OnboardingStepDto[] = [
      { step: 'PROFILE', done: Boolean(salon.description && salon.phone) },
      { step: 'CATEGORY', done: salon.categories.length > 0 },
      { step: 'BRANCH', done: branch !== null },
      { step: 'SERVICE', done: service !== null },
      { step: 'STAFF', done: staff !== null },
    ];
    return {
      name: salon.tenant.name,
      slug: salon.slug,
      description: salon.description,
      phone: salon.phone,
      email: salon.email,
      categories: salon.categories.map((c) => c.categoryCode),
      logo: logo ? toImage(logo) : null,
      gallery: salon.tenant.files.filter((f) => f.purpose === 'SALON_GALLERY').map(toImage),
      publishedAt: salon.publishedAt?.toISOString() ?? null,
      onboarding,
    };
  }

  private record(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string): Promise<void> {
    return this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'tenant', targetId: tenantId });
  }
}
