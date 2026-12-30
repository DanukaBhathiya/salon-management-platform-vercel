import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { visibleBranch } from '../access/branch-scope.js';
import { assertNoUpcoming } from '../appointments/upcoming.js';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertRoomFor } from '../subscriptions/entitlements.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { BranchDto, BranchPageDto, OpeningPeriodDto, SaveBranchDto } from './branch.dto.js';
import { findOpeningHoursProblem, toMinutes, toTime } from './opening-hours.js';

const INCLUDE = {
  openingHours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }] },
} satisfies Prisma.BranchInclude;
type BranchRow = Prisma.BranchGetPayload<{ include: typeof INCLUDE }>;

export const toBranchDto = ({ id, name, address, city, phone, status, openingHours }: BranchRow): BranchDto => ({
  id,
  name,
  address,
  city,
  phone,
  status,
  openingHours: openingHours.map((h) => ({ weekday: h.weekday, opens: toTime(h.opensAt), closes: toTime(h.closesAt) })),
});

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, 'BRANCH_NOT_FOUND', 'The branch was not found.');

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: TenantContext, { page, pageSize }: PageQuery): Promise<BranchPageDto> {
    const where: Prisma.BranchWhereInput = { tenantId: tenant.tenantId, status: { not: 'ARCHIVED' }, ...visibleBranch(tenant) };
    const [rows, total] = await Promise.all([
      this.prisma.branch.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.branch.count({ where }),
    ]);
    return { items: rows.map(toBranchDto), page, pageSize, total };
  }

  async get(tenant: TenantContext, id: string): Promise<BranchDto> {
    const branch = await this.prisma.branch.findFirst({
      where: { tenantId: tenant.tenantId, status: { not: 'ARCHIVED' }, AND: [{ id }, visibleBranch(tenant)] },
      include: INCLUDE,
    });
    if (!branch) throw notFound();
    return toBranchDto(branch);
  }

  create({ tenantId }: TenantContext, actorUserId: string, { openingHours, ...data }: SaveBranchDto): Promise<BranchDto> {
    this.assertValidHours(openingHours);
    return this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      if (data.status === 'ACTIVE') await assertRoomFor(tx, tenantId, 'branch');
      const { id } = await tx.branch.create({ data: { ...data, tenantId } });
      await this.replaceHours(tx, tenantId, id, openingHours);
      await this.record(tx, 'branch.created', tenantId, actorUserId, id);
      return toBranchDto(await tx.branch.findUniqueOrThrow({ where: { id }, include: INCLUDE }));
    });
  }

  update(
    { tenantId }: TenantContext,
    actorUserId: string,
    id: string,
    { openingHours, ...data }: SaveBranchDto,
  ): Promise<BranchDto> {
    this.assertValidHours(openingHours);
    return this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      if (data.status === 'ACTIVE') await assertRoomFor(tx, tenantId, 'branch', id);
      const { count } = await tx.branch.updateMany({ where: { id, tenantId, status: { not: 'ARCHIVED' } }, data });
      if (count === 0) throw notFound();
      await this.replaceHours(tx, tenantId, id, openingHours);
      await this.record(tx, 'branch.updated', tenantId, actorUserId, id);
      return toBranchDto(await tx.branch.findUniqueOrThrow({ where: { id }, include: INCLUDE }));
    });
  }

  async archive({ tenantId }: TenantContext, actorUserId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Otherwise a service being saved now could still be linked to this branch.
      await lockTenant(tx, tenantId);
      await assertNoUpcoming(tx, { tenantId, branchId: id }, 'Move or cancel the upcoming appointments at this branch first.');
      const { count } = await tx.branch.updateMany({
        where: { id, tenantId, status: { not: 'ARCHIVED' } },
        data: { status: 'ARCHIVED' },
      });
      if (count === 0) throw notFound();
      await tx.serviceBranch.deleteMany({ where: { tenantId, branchId: id } });
      // Working hours at the branch go with the assignment.
      await tx.employeeBranch.deleteMany({ where: { tenantId, branchId: id } });
      await tx.membershipBranch.deleteMany({ where: { tenantId, branchId: id } });
      await this.record(tx, 'branch.archived', tenantId, actorUserId, id);
    });
  }

  private assertValidHours(openingHours: OpeningPeriodDto[]): void {
    const problem = findOpeningHoursProblem(openingHours);
    if (problem) {
      throw invalidField('openingHours', problem);
    }
  }

  private async replaceHours(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    openingHours: OpeningPeriodDto[],
  ): Promise<void> {
    await tx.branchOpeningHours.deleteMany({ where: { tenantId, branchId } });
    await tx.branchOpeningHours.createMany({
      data: openingHours.map(({ weekday, opens, closes }) => ({
        tenantId,
        branchId,
        weekday,
        opensAt: toMinutes(opens),
        closesAt: toMinutes(closes),
      })),
    });
  }

  private record(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string, targetId: string) {
    return this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'branch', targetId });
  }
}
