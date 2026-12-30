import { HttpStatus, Injectable } from '@nestjs/common';
import { ACTIVE_STATUSES } from '../appointments/status.js';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import { PasswordService } from './password.service.js';
import { generateToken } from './tokens.js';

const conflict = (code: string, message: string) => new ApiException(HttpStatus.CONFLICT, code, message);

/**
 * Removes the personal data of an account and ends its access everywhere.
 * What a salon wrote down about a booking is the salon's own record. The salon can erase that itself.
 */
@Injectable()
export class AccountDeletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  async delete(userId: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'INCORRECT_PASSWORD', 'The password is incorrect.');
    }
    // Matches no password that anyone knows.
    const passwordHash = await this.passwords.hash(generateToken());

    await this.prisma.$transaction(async (tx) => {
      // New bookings and memberships refer to this row, so they wait.
      await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const upcoming = await tx.appointment.count({
        where: { customer: { userId }, status: { in: [...ACTIVE_STATUSES] }, endsAt: { gt: new Date() } },
      });
      if (upcoming > 0) throw conflict('UPCOMING_APPOINTMENTS', 'You have upcoming bookings. Cancel them first.');
      await this.leaveBusinesses(tx, userId);

      await tx.customer.updateMany({ where: { userId }, data: { userId: null } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.actionToken.deleteMany({ where: { userId } });
      await tx.invitation.deleteMany({ where: { email: user.email } });
      await tx.user.update({
        where: { id: userId },
        data: {
          status: 'DELETED',
          // ".invalid" can never receive email. The address becomes free for a new account.
          email: `${userId}@deleted.invalid`,
          fullName: 'Deleted user',
          phone: null,
          platformRole: null,
          emailVerifiedAt: null,
          passwordHash,
        },
      });
      await this.audit.record(tx, { action: 'user.deleted', actorUserId: userId, targetType: 'user', targetId: userId });
    });
  }

  private async leaveBusinesses(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const memberships = await tx.tenantMembership.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { roles: true, tenant: { select: { name: true, status: true } } },
      // Always in the same order, so that two deletions cannot wait for each other.
      orderBy: { tenantId: 'asc' },
    });
    for (const { id, tenantId, tenant, roles } of memberships) {
      await lockTenant(tx, tenantId);
      if (tenant.status !== 'DEACTIVATED' && roles.some((r) => r.role === 'SALON_OWNER')) {
        const otherOwners = await tx.tenantMembership.count({
          where: { tenantId, status: 'ACTIVE', id: { not: id }, roles: { some: { role: 'SALON_OWNER' } } },
        });
        if (otherOwners === 0) {
          throw conflict('LAST_OWNER', `You are the only owner of ${tenant.name}. Make someone else an owner, or ask us to close the business first.`);
        }
      }
      await tx.tenantMembership.update({ where: { id }, data: { status: 'REMOVED' } });
      await tx.employee.updateMany({ where: { tenantId, membershipId: id }, data: { membershipId: null } });
      await this.audit.record(tx, { action: 'member.left', actorUserId: userId, tenantId, targetType: 'membership', targetId: id });
    }
  }
}
