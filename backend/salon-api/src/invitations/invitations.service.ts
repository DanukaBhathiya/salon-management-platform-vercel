import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthContext, TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import { hashToken } from '../auth/tokens.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import type { Invitation, Prisma } from '../generated/prisma/client.js';
import { AccountMailQueue } from '../mail/account-mail.queue.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { AcceptedInvitationDto, CreateInvitationDto, InvitationDto, InvitationPreviewDto } from './invitation.dto.js';

const VALID_MS = 7 * 86_400_000;
const OPEN = { acceptedAt: null, revokedAt: null } as const;
/** Safety limit that lets the list be returned in one response. */
const MAX_OPEN = 200;

const toDto = ({ id, email, role, allBranches, branchIds, employeeId, expiresAt }: Invitation): InvitationDto => ({
  id,
  email,
  role,
  allBranches,
  branchIds,
  employeeId,
  expiresAt: expiresAt.toISOString(),
});
const invalidLink = () =>
  new ApiException(HttpStatus.BAD_REQUEST, 'INVALID_OR_EXPIRED_TOKEN', 'This invitation is invalid or has expired.');

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: AccountMailQueue,
  ) {}

  /** Includes expired invitations, so that they can be sent again. */
  async list({ tenantId }: TenantContext): Promise<InvitationDto[]> {
    const rows = await this.prisma.invitation.findMany({
      where: { tenantId, ...OPEN },
      orderBy: { createdAt: 'desc' },
      take: MAX_OPEN,
    });
    return rows.map(toDto);
  }

  async create({ tenantId }: TenantContext, actorUserId: string, dto: CreateInvitationDto): Promise<InvitationDto> {
    const { email, role, employeeId } = dto;
    const allBranches = role === 'SALON_MANAGER' && dto.allBranches;
    const branchIds = role === 'SALON_MANAGER' && !allBranches ? dto.branchIds : [];
    if (role === 'EMPLOYEE' && !employeeId) throw invalidField('employeeId', 'Choose the staff member');
    if (role === 'SALON_MANAGER' && !allBranches && branchIds.length === 0) {
      throw invalidField('branchIds', 'Choose at least one branch');
    }

    const invitation = await this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      if (await tx.tenantMembership.findFirst({ where: { tenantId, status: 'ACTIVE', user: { email } } })) {
        throw new ApiException(HttpStatus.CONFLICT, 'ALREADY_MEMBER', 'This person already has access to the business.');
      }
      const open = await tx.invitation.findMany({ where: { tenantId, ...OPEN }, select: { email: true, employeeId: true } });
      if (open.some((i) => i.email === email || (employeeId && i.employeeId === employeeId))) {
        throw new ApiException(HttpStatus.CONFLICT, 'INVITATION_EXISTS', 'There is already an open invitation. Send it again or cancel it.');
      }
      if (open.length >= MAX_OPEN) {
        throw new ApiException(HttpStatus.CONFLICT, 'TOO_MANY_INVITATIONS', `You can have up to ${MAX_OPEN} open invitations.`);
      }
      const branches = await tx.branch.count({ where: { id: { in: branchIds }, tenantId, status: { not: 'ARCHIVED' } } });
      if (branches !== branchIds.length) throw invalidField('branchIds', 'Choose from your own branches');
      if (employeeId) {
        const employee = await tx.employee.findFirst({
          where: { id: employeeId, tenantId, status: { not: 'ARCHIVED' } },
          select: { membershipId: true },
        });
        if (!employee) throw invalidField('employeeId', 'Choose one of your staff');
        if (employee.membershipId) throw invalidField('employeeId', 'This staff member already has a login');
      }
      const created = await tx.invitation.create({
        data: { tenantId, email, role, employeeId, allBranches, branchIds, expiresAt: new Date(Date.now() + VALID_MS) },
      });
      await this.record(tx, 'invitation.created', actorUserId, created);
      return created;
    });
    await this.mail.enqueueInvitation(invitation.id);
    return toDto(invitation);
  }

  /** The new email has a new link, and the old one stops working. */
  async resend({ tenantId }: TenantContext, actorUserId: string, id: string): Promise<InvitationDto> {
    const invitation = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.invitation.updateMany({
        where: { id, tenantId, ...OPEN },
        data: { expiresAt: new Date(Date.now() + VALID_MS), tokenHash: null },
      });
      if (count === 0) throw this.notFound();
      const updated = await tx.invitation.findUniqueOrThrow({ where: { id } });
      await this.record(tx, 'invitation.resent', actorUserId, updated);
      return updated;
    });
    await this.mail.enqueueInvitation(id);
    return toDto(invitation);
  }

  async revoke({ tenantId }: TenantContext, actorUserId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.invitation.updateMany({ where: { id, tenantId, ...OPEN }, data: { revokedAt: new Date() } });
      if (count === 0) throw this.notFound();
      await this.record(tx, 'invitation.revoked', actorUserId, await tx.invitation.findUniqueOrThrow({ where: { id } }));
    });
  }

  async preview(token: string): Promise<InvitationPreviewDto> {
    const invitation = await this.findByToken(this.prisma, token);
    return { businessName: invitation.tenant.name, email: invitation.email, role: invitation.role };
  }

  /** The account must have the invited address, so a forwarded link gives nothing. */
  accept({ userId }: AuthContext, token: string): Promise<AcceptedInvitationDto> {
    return this.prisma.$transaction(async (tx) => {
      const { tenantId } = await this.findByToken(tx, token);
      await lockTenant(tx, tenantId);
      // Read again: it may have been cancelled or accepted before the lock.
      const invitation = await this.findByToken(tx, token);
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (user.email !== invitation.email) {
        throw new ApiException(HttpStatus.FORBIDDEN, 'WRONG_ACCOUNT', 'This invitation was sent to a different email address.');
      }
      const existing = await tx.tenantMembership.findUnique({ where: { tenantId_userId: { tenantId, userId } } });
      if (existing?.status === 'ACTIVE') {
        throw new ApiException(HttpStatus.CONFLICT, 'ALREADY_MEMBER', 'You already have access to this business.');
      }
      const branches = await tx.branch.findMany({
        where: { id: { in: invitation.branchIds }, tenantId, status: { not: 'ARCHIVED' } },
        select: { id: true },
      });
      const { id: membershipId } = await tx.tenantMembership.upsert({
        where: { tenantId_userId: { tenantId, userId } },
        create: { tenantId, userId, allBranches: invitation.allBranches },
        update: { status: 'ACTIVE', allBranches: invitation.allBranches },
      });
      // A returning member gets only what this invitation says.
      await tx.membershipRole.deleteMany({ where: { membershipId } });
      await tx.membershipRole.create({ data: { membershipId, role: invitation.role } });
      await tx.membershipBranch.deleteMany({ where: { tenantId, membershipId } });
      await tx.membershipBranch.createMany({ data: branches.map(({ id }) => ({ tenantId, membershipId, branchId: id })) });
      if (invitation.employeeId) {
        await tx.employee.updateMany({
          where: { id: invitation.employeeId, tenantId, membershipId: null, status: { not: 'ARCHIVED' } },
          data: { membershipId },
        });
      }
      const now = new Date();
      await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: now } });
      // Receiving the email proves ownership of the address.
      await tx.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
      await this.record(tx, 'invitation.accepted', userId, invitation);
      return { tenantId };
    });
  }

  private async findByToken(db: Prisma.TransactionClient, token: string) {
    const invitation = await db.invitation.findFirst({
      where: { tokenHash: hashToken(token), ...OPEN, expiresAt: { gt: new Date() }, tenant: { status: 'ACTIVE' } },
      include: { tenant: { select: { name: true } } },
    });
    if (!invitation) throw invalidLink();
    return invitation;
  }

  private notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, 'INVITATION_NOT_FOUND', 'The invitation was not found.');
  }

  private record(tx: Prisma.TransactionClient, action: string, actorUserId: string, { id, tenantId, role }: Invitation) {
    return this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'invitation', targetId: id, metadata: { role } });
  }
}
