import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { SessionRevocationReason } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { generateToken, hashToken } from './tokens.js';

const SESSION_DAYS = 30;
/** Two tabs refreshing together look like token theft. Within this window they are not treated as such. */
const ROTATION_GRACE_MS = 10_000;

export interface IssuedSession {
  userId: string;
  sessionId: string;
  refreshToken: string;
  expiresAt: Date;
}

/** Each sign-in is a session. Refreshing swaps its single-use refresh token for a new one. */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(tx: Prisma.TransactionClient, userId: string): Promise<IssuedSession> {
    const refreshToken = generateToken();
    const session = await tx.session.create({
      data: {
        userId,
        expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
        refreshTokens: { create: { tokenHash: hashToken(refreshToken) } },
      },
    });
    return { userId, sessionId: session.id, refreshToken, expiresAt: session.expiresAt };
  }

  async rotate(presented: string): Promise<IssuedSession> {
    // Failures are returned, not thrown, so that revoking a stolen session is committed.
    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const token = await tx.refreshToken.findUnique({
        where: { tokenHash: hashToken(presented) },
        include: { session: { include: { user: { select: { status: true } } } } },
      });
      if (!token || token.session.revokedAt || token.session.expiresAt <= now || token.session.user.status !== 'ACTIVE') {
        return 'invalid' as const;
      }

      const { id: sessionId, userId, expiresAt } = token.session;
      // Of several concurrent requests, only one can change usedAt from null.
      const claimed = await tx.refreshToken.updateMany({ where: { id: token.id, usedAt: null }, data: { usedAt: now } });
      if (claimed.count === 0) {
        const { usedAt } = await tx.refreshToken.findUniqueOrThrow({ where: { id: token.id } });
        if (usedAt && now.getTime() - usedAt.getTime() < ROTATION_GRACE_MS) return 'rotated' as const;

        await this.revoke(tx, { id: sessionId }, 'TOKEN_REUSE');
        await this.audit.record(tx, {
          action: 'session.token_reuse_detected',
          actorUserId: userId,
          targetType: 'session',
          targetId: sessionId,
        });
        return 'reused' as const;
      }

      const refreshToken = generateToken();
      await tx.refreshToken.create({ data: { sessionId, tokenHash: hashToken(refreshToken) } });
      return { userId, sessionId, refreshToken, expiresAt };
    });

    if (typeof result === 'object') return result;
    if (result === 'rotated') {
      throw new ApiException(HttpStatus.CONFLICT, 'REFRESH_ALREADY_ROTATED', 'The session was just refreshed. Try again.');
    }
    if (result === 'reused') this.logger.warn('Refresh token reuse detected; session revoked');
    throw new ApiException(HttpStatus.UNAUTHORIZED, 'SESSION_EXPIRED', 'Your session has ended. Sign in again.');
  }

  async revokeByToken(refreshToken: string): Promise<void> {
    await this.revoke(this.prisma, { refreshTokens: { some: { tokenHash: hashToken(refreshToken) } } }, 'SIGNED_OUT');
  }

  async revoke(
    tx: Prisma.TransactionClient,
    where: Prisma.SessionWhereInput,
    reason: SessionRevocationReason,
  ): Promise<void> {
    await tx.session.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: new Date(), revocationReason: reason },
    });
  }
}
