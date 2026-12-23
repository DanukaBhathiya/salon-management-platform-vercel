import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { TenantRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { MemberDto, MemberPageDto } from './member.dto.js';

const INCLUDE = { roles: true, user: { select: { fullName: true, email: true } } } as const;
type MemberRow = Prisma.TenantMembershipGetPayload<{ include: typeof INCLUDE }>;

const toDto = ({ id, user, roles }: MemberRow): MemberDto => ({ id, ...user, roles: roles.map((r) => r.role) });

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list({ tenantId }: TenantContext, { page, pageSize }: PageQuery): Promise<MemberPageDto> {
    const where = { tenantId, status: 'ACTIVE' } as const;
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

  updateRoles(tenant: TenantContext, actorUserId: string, memberId: string, roles: TenantRole[]): Promise<MemberDto> {
    return this.change(tenant, memberId, roles.includes('SALON_OWNER'), async (tx, member) => {
      const updated = await tx.tenantMembership.update({
        where: { id: member.id },
        data: { roles: { deleteMany: {}, create: roles.map((role) => ({ role })) } },
        include: INCLUDE,
      });
      await this.record(tx, 'member.roles_changed', tenant, actorUserId, member, { to: roles });
      return toDto(updated);
    });
  }

  /** Ends access at once. The row stays, because history refers to it. */
  remove(tenant: TenantContext, actorUserId: string, memberId: string): Promise<void> {
    return this.change(tenant, memberId, false, async (tx, member) => {
      await tx.tenantMembership.update({ where: { id: member.id }, data: { status: 'REMOVED' } });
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
