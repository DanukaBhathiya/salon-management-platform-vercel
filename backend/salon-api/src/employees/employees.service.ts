import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { assertMayChange, linkedToVisibleBranch } from '../access/branch-scope.js';
import { assertNoUpcoming } from '../appointments/upcoming.js';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertRoomFor } from '../subscriptions/entitlements.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { EmployeeDto, EmployeePageDto, SaveEmployeeDto } from './employee.dto.js';

const INCLUDE = {
  branches: { select: { branchId: true } },
  services: { select: { serviceId: true } },
  files: { where: { status: 'READY' }, select: { id: true, objectKey: true } },
  membership: { select: { status: true, roles: true, user: { select: { email: true } } } },
} satisfies Prisma.EmployeeInclude;
type EmployeeRow = Prisma.EmployeeGetPayload<{ include: typeof INCLUDE }>;

export const employeeNotFound = () => new ApiException(HttpStatus.NOT_FOUND, 'EMPLOYEE_NOT_FOUND', 'The staff member was not found.');

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
  ) {}

  async list(tenant: TenantContext, { page, pageSize }: PageQuery): Promise<EmployeePageDto> {
    const where = { tenantId: tenant.tenantId, status: { not: 'ARCHIVED' }, ...linkedToVisibleBranch(tenant) } as const;
    const [rows, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.employee.count({ where }),
    ]);
    return { items: rows.map((row) => this.toDto(row)), page, pageSize, total };
  }

  async get(tenant: TenantContext, id: string): Promise<EmployeeDto> {
    const employee = await this.prisma.employee.findFirst({
      where: { id, tenantId: tenant.tenantId, status: { not: 'ARCHIVED' }, ...linkedToVisibleBranch(tenant) },
      include: INCLUDE,
    });
    if (!employee) throw employeeNotFound();
    return this.toDto(employee);
  }

  async assertEditable(tenant: TenantContext, id: string): Promise<void> {
    await findEditableEmployee(this.prisma, tenant, id);
  }

  create(tenant: TenantContext, actorUserId: string, dto: SaveEmployeeDto): Promise<EmployeeDto> {
    const { tenantId } = tenant;
    const { branchIds, serviceIds, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      await this.assertLinks(tx, tenant, dto);
      if (data.status === 'ACTIVE') await assertRoomFor(tx, tenantId, 'employee');
      const { id } = await tx.employee.create({ data: { ...data, tenantId } });
      await tx.employeeBranch.createMany({ data: branchIds.map((branchId) => ({ tenantId, employeeId: id, branchId })) });
      await tx.employeeService.createMany({ data: serviceIds.map((serviceId) => ({ tenantId, employeeId: id, serviceId })) });
      return this.finish(tx, 'employee.created', tenantId, actorUserId, id);
    });
  }

  update(tenant: TenantContext, actorUserId: string, id: string, dto: SaveEmployeeDto): Promise<EmployeeDto> {
    const { tenantId } = tenant;
    const { branchIds, serviceIds, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      await findEditableEmployee(tx, tenant, id);
      await this.assertLinks(tx, tenant, dto, id);
      if (data.status === 'ACTIVE') await assertRoomFor(tx, tenantId, 'employee', id);
      await tx.employee.update({ where: { id }, data });
      // Kept assignments must stay in place, because deleting one also deletes its working hours.
      await tx.employeeBranch.deleteMany({ where: { tenantId, employeeId: id, branchId: { notIn: branchIds } } });
      await tx.employeeBranch.createMany({
        data: branchIds.map((branchId) => ({ tenantId, employeeId: id, branchId })),
        skipDuplicates: true,
      });
      // Services a limited manager cannot see are kept, since they cannot know about them.
      await tx.employeeService.deleteMany({
        where: { tenantId, employeeId: id, serviceId: { notIn: serviceIds }, service: linkedToVisibleBranch(tenant) },
      });
      await tx.employeeService.createMany({
        data: serviceIds.map((serviceId) => ({ tenantId, employeeId: id, serviceId })),
        skipDuplicates: true,
      });
      return this.finish(tx, 'employee.updated', tenantId, actorUserId, id);
    });
  }

  /** Also ends a login that exists only for this staff profile. */
  async archive(tenant: TenantContext, actorUserId: string, id: string): Promise<void> {
    const { tenantId } = tenant;
    await this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      const { membershipId } = await findEditableEmployee(tx, tenant, id);
      await assertNoUpcoming(tx, { tenantId, employeeId: id }, 'Move or cancel the upcoming appointments of this person first.');
      if (membershipId) {
        await tx.tenantMembership.updateMany({
          where: { id: membershipId, tenantId, roles: { every: { role: 'EMPLOYEE' } } },
          data: { status: 'REMOVED' },
        });
      }
      await tx.employee.update({ where: { id }, data: { status: 'ARCHIVED', membershipId: null } });
      await tx.employeeBranch.deleteMany({ where: { tenantId, employeeId: id } });
      await tx.employeeService.deleteMany({ where: { tenantId, employeeId: id } });
      await tx.invitation.updateMany({
        where: { tenantId, employeeId: id, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.fileObject.updateMany({ where: { tenantId, employeeId: id }, data: { status: 'DELETED' } });
      await this.record(tx, 'employee.archived', tenantId, actorUserId, id);
    });
  }

  private async assertLinks(tx: Prisma.TransactionClient, tenant: TenantContext, dto: SaveEmployeeDto, id?: string): Promise<void> {
    const { tenantId } = tenant;
    assertMayChange(tenant, dto.branchIds);
    const status = { not: 'ARCHIVED' } as const;
    if ((await tx.branch.count({ where: { id: { in: dto.branchIds }, tenantId, status } })) !== dto.branchIds.length) {
      throw invalidField('branchIds', 'Choose from your own branches');
    }
    // A limited manager may choose services they can see, and keep those the person already has.
    const allowed = tenant.branchIds ? { OR: [linkedToVisibleBranch(tenant), ...(id ? [{ employees: { some: { employeeId: id } } }] : [])] } : {};
    if ((await tx.service.count({ where: { id: { in: dto.serviceIds }, tenantId, status, ...allowed } })) !== dto.serviceIds.length) {
      throw invalidField('serviceIds', 'Choose from your own services');
    }
  }

  private async finish(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string, id: string) {
    await this.record(tx, action, tenantId, actorUserId, id);
    return this.toDto(await tx.employee.findUniqueOrThrow({ where: { id }, include: INCLUDE }));
  }

  private record(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string, targetId: string) {
    return this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'employee', targetId });
  }

  private toDto(row: EmployeeRow): EmployeeDto {
    return {
      id: row.id,
      fullName: row.fullName,
      jobTitle: row.jobTitle,
      phone: row.phone,
      status: row.status,
      isPublic: row.isPublic,
      branchIds: row.branches.map((b) => b.branchId),
      serviceIds: row.services.map((s) => s.serviceId),
      photo: row.files[0] ? { id: row.files[0].id, url: this.media.urlOf(row.files[0]) } : null,
      account:
        row.membership?.status === 'ACTIVE'
          ? { email: row.membership.user.email, roles: row.membership.roles.map((r) => r.role) }
          : null,
    };
  }
}

/** Finds an employee the caller can see, and checks that they may change every branch involved. */
export async function findEditableEmployee(db: Prisma.TransactionClient, tenant: TenantContext, id: string) {
  const employee = await db.employee.findFirst({
    where: { id, tenantId: tenant.tenantId, status: { not: 'ARCHIVED' }, ...linkedToVisibleBranch(tenant) },
    select: { id: true, membershipId: true, branches: { select: { branchId: true } } },
  });
  if (!employee) throw employeeNotFound();
  assertMayChange(
    tenant,
    employee.branches.map((b) => b.branchId),
  );
  return employee;
}
