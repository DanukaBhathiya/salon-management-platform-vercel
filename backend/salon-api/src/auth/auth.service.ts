import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import type { ActionTokenPurpose } from '../generated/prisma/enums.js';
import { AccountMailQueue } from '../mail/account-mail.queue.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ChangePasswordDto, CurrentUserDto, LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto.js';
import { PasswordService } from './password.service.js';
import { type IssuedSession, SessionService } from './session.service.js';
import { hashToken } from './tokens.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly mail: AccountMailQueue,
    private readonly audit: AuditService,
  ) {}

  async register(dto: RegisterDto): Promise<IssuedSession> {
    const passwordHash = await this.passwords.hash(dto.password);
    try {
      const session = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: { email: dto.email, fullName: dto.fullName, passwordHash } });
        await this.record(tx, 'user.registered', user.id);
        return this.sessions.create(tx, user.id);
      });
      // Not fatal if it fails: the user can ask for another email.
      await this.mail.enqueue('EMAIL_VERIFICATION', session.userId);
      return session;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException(HttpStatus.CONFLICT, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const valid = await this.passwords.verify(user?.passwordHash, dto.password);
    if (!user || !valid) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'The email or password is incorrect.');
    }
    // Only revealed to someone who knows the password.
    if (user.status !== 'ACTIVE') {
      throw new ApiException(HttpStatus.FORBIDDEN, 'ACCOUNT_SUSPENDED', 'This account is suspended.');
    }
    return this.prisma.$transaction((tx) => this.sessions.create(tx, user.id));
  }

  async currentUser(userId: string): Promise<CurrentUserDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        memberships: {
          where: { status: 'ACTIVE' },
          include: { roles: true, tenant: { select: { name: true, status: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      emailVerified: user.emailVerifiedAt !== null,
      platformRole: user.platformRole,
      memberships: user.memberships.map((m) => ({
        tenantId: m.tenantId,
        tenantName: m.tenant.name,
        tenantStatus: m.tenant.status,
        roles: m.roles.map((r) => r.role),
      })),
    };
  }

  async verifyEmail(token: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const userId = await this.consumeToken(tx, token, 'EMAIL_VERIFICATION');
      await tx.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
      await this.record(tx, 'user.email_verified', userId);
    });
  }

  async resendVerification(userId: string): Promise<void> {
    await this.mail.enqueue('EMAIL_VERIFICATION', userId);
  }

  /** Behaves the same whether or not the account exists. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email, status: 'ACTIVE' }, select: { id: true } });
    if (user) await this.mail.enqueue('PASSWORD_RESET', user.id);
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const passwordHash = await this.passwords.hash(dto.password);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const userId = await this.consumeToken(tx, dto.token, 'PASSWORD_RESET');
      const user = await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      // Receiving the email also proves ownership of the address.
      if (!user.emailVerifiedAt) await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: now } });
      await tx.actionToken.updateMany({ where: { userId, purpose: 'PASSWORD_RESET', usedAt: null }, data: { usedAt: now } });
      await this.sessions.revoke(tx, { userId }, 'PASSWORD_CHANGED');
      await this.record(tx, 'user.password_reset', userId);
    });
  }

  async changePassword(userId: string, sessionId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, dto.currentPassword))) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'INCORRECT_PASSWORD', 'The current password is incorrect.');
    }
    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await this.sessions.revoke(tx, { userId, id: { not: sessionId } }, 'PASSWORD_CHANGED');
      await this.record(tx, 'user.password_changed', userId);
    });
  }

  /** Single use, even when two requests arrive together. */
  private async consumeToken(tx: Prisma.TransactionClient, token: string, purpose: ActionTokenPurpose): Promise<string> {
    const now = new Date();
    const tokenHash = hashToken(token);
    const { count } = await tx.actionToken.updateMany({
      where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: now }, user: { status: 'ACTIVE' } },
      data: { usedAt: now },
    });
    if (count === 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'INVALID_OR_EXPIRED_TOKEN', 'This link is invalid or has expired.');
    }
    return (await tx.actionToken.findUniqueOrThrow({ where: { tokenHash } })).userId;
  }

  private record(tx: Prisma.TransactionClient, action: string, userId: string): Promise<void> {
    return this.audit.record(tx, { action, actorUserId: userId, targetType: 'user', targetId: userId });
  }
}
