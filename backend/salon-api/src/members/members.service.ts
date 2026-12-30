import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { MemberDto, MemberPageDto, UpdateRolesDto } from './member.dto.js';

const INCLUDE = {
  roles: true,
  user: { select: { fullName: true, email: true } },
  branches: { select: { branchId: true } },
  employee: { select: { id: true } },
} as const;
type MemberRow = Prisma.TenantMembershipGetPayload<{ include: typeof INCLUDE }>;

const toDto = ({ id, user, roles, allBranches, branches, employee }: MemberRow): MemberDto => ({
  id,
  ...user,
  roles: roles.map((r) => r.role),
  allBranches,
  branchIds: branches.map((b) => b.branchId),
  employeeId: employee?.id ?? null,
});

/** A limited manager sees themselves and the staff of their branches. */
const visibleMember = ({ branchIds, membershipId }: TenantContext): Prisma.TenantMembershipWhereInput =>
  branchIds
    ? { OR: [{ id: membershipId }, { employee: { branches: { some: { branchId: { in: branchIds } } } } }] }
    : {};

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: TenantContext, { page, pageSize }: PageQuery): Promise<MemberPageDto> {
    const where: Prisma.TenantMembershipWhereInput = { tenantId: tenant.tenantId, status: 'ACTIVE', ...visibleMember(tenant) };
    const [rows, total] = await Promise.all([
      this.prisma.tenantMembership.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.tenantMembership.count({ where }),
    ]);
    return { items: rows.map(toDto), page, pageSize, total };
  }

  updateRoles(tenant: TenantContext, actorUserId: string, memberId: string, dto: UpdateRolesDto): Promise<MemberDto> {
    const { tenantId } = tenant;
    const { roles, allBranches } = dto;
    return this.change(tenant, memberId, roles.includes('SALON_OWNER'), async (tx, member) => {
      if (allBranches !== undefined) {
        const branchIds = allBranches ? [] : (dto.branchIds ?? []);
        const found = await tx.branch.count({ where: { id: { in: branchIds }, tenantId, status: { not: 'ARCHIVED' } } });
        if (found !== branchIds.length) throw invalidField('branchIds', 'Choose from your own branches');
        await tx.membershipBranch.deleteMany({ where: { tenantId, membershipId: member.id } });
        await tx.membershipBranch.createMany({ data: branchIds.map((branchId) => ({ tenantId, membershipId: member.id, branchId })) });
      }
      const updated = await tx.tenantMembership.update({
        where: { id: member.id },
        data: { allBranches, roles: { deleteMany: {}, create: roles.map((role) => ({ role })) } },
        include: INCLUDE,
      });
      await this.record(tx, 'member.roles_changed', tenant, actorUserId, member, { to: roles, ...(allBranches === undefined ? {} : { allBranches }) });
      return toDto(updated);
    });
  }

  /** Ends access at once. The row stays, because history refers to it. */
  remove(tenant: TenantContext, actorUserId: string, memberId: string): Promise<void> {
    return this.change(tenant, memberId, false, async (tx, member) => {
      await tx.tenantMembership.update({ where: { id: member.id }, data: { status: 'REMOVED' } });
      // Frees the staff profile for a new login.
      await tx.employee.updateMany({ where: { tenantId: tenant.tenantId, membershipId: member.id }, data: { membershipId: null } });
      await this.record(tx, 'member.removed', tenant, actorUserId, member);
    });
  }

  /** Finds the member inside the caller's tenant and keeps at least one owner. */
  private change<T>(
    { tenantId }: TenantContext,
    memberId: string,
    staysOwner: boolean,
    apply: (tx: Prisma.TransactionClient, member: MemberRow) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      // Serializes changes per tenant, so two owners cannot remove each other at the same time.
      await lockTenant(tx, tenantId);
      const member = await tx.tenantMembership.findUnique({
        where: { id: memberId, tenantId, status: 'ACTIVE' },
        include: INCLUDE,
      });
      if (!member) throw new ApiException(HttpStatus.NOT_FOUND, 'MEMBER_NOT_FOUND', 'The member was not found.');

      if (!staysOwner && member.roles.some((r) => r.role === 'SALON_OWNER')) {
        const otherOwners = await tx.tenantMembership.count({
          where: { tenantId, status: 'ACTIVE', id: { not: memberId }, roles: { some: { role: 'SALON_OWNER' } } },
        });
        if (otherOwners === 0) {
          throw new ApiException(HttpStatus.CONFLICT, 'LAST_OWNER', 'A business must have at least one owner.');
        }
      }
      return apply(tx, member);
    });
  }

  private record(
    tx: Prisma.TransactionClient,
    action: string,
    { tenantId }: TenantContext,
    actorUserId: string,
    member: MemberRow,
    metadata: Prisma.InputJsonObject = {},
  ): Promise<void> {
    return this.audit.record(tx, {
      action,
      actorUserId,
      tenantId,
      targetType: 'membership',
      targetId: member.id,
      metadata: { from: member.roles.map((r) => r.role), ...metadata },
    });
  }
}
