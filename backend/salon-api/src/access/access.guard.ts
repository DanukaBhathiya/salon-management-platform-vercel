import { type CanActivate, type ExecutionContext, ForbiddenException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import type { Request } from 'express';
import { AccessTokenService } from '../auth/access-token.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { getRequestContext } from '../common/logging/request-context.js';
import type { PlatformRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ACCESS, type AccessRule, TENANT_HEADER } from './access.decorators.js';
import type { AuthContext, TenantContext } from './access.types.js';
import { hasPermission } from './permissions.js';

/**
 * The single authorization check for every HTTP route. A route without an
 * access decorator is refused, so a forgotten decorator cannot expose data.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  private readonly logger = new Logger(AccessGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule) {
      this.logger.error(`${context.getClass().name}.${context.getHandler().name} has no access decorator`);
      throw new ForbiddenException();
    }
    if (rule.kind === 'public') return true;

    const request = context.switchToHttp().getRequest<Request>();
    // An expired sign-in is refused, not ignored, so that the browser renews it.
    if (rule.kind === 'visitor' && !request.get('authorization')) return true;
    const log = getRequestContext();
    const { platformRole, ...auth } = await this.authenticate(request);
    request.auth = auth;
    if (log) log.userId = request.auth.userId;
    if (rule.kind === 'platform') {
      if (platformRole !== 'SUPER_ADMIN' || !auth.emailVerified) throw new ForbiddenException();
      return true;
    }
    if (rule.kind !== 'tenant') return true;

    request.tenant = await this.resolveTenant(request, request.auth);
    if (log) log.tenantId = request.tenant.tenantId;
    if (!hasPermission(request.tenant.roles, rule.permission)) throw new ForbiddenException();
    return true;
  }

  /** Checks the session on every request, so sign-out and suspension apply at once. */
  private async authenticate(request: Request): Promise<AuthContext & { platformRole: PlatformRole | null }> {
    const token = /^Bearer (\S+)$/i.exec(request.get('authorization') ?? '')?.[1];
    const claims = token ? await this.tokens.verify(token) : null;
    const session = claims
      ? await this.prisma.session.findUnique({
          where: { id: claims.sessionId, userId: claims.userId },
          select: { revokedAt: true, expiresAt: true, user: { select: { status: true, emailVerifiedAt: true, platformRole: true } } },
        })
      : null;
    if (!claims || !session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') {
      throw new ApiException(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Sign in to continue.');
    }
    return { ...claims, emailVerified: session.user.emailVerifiedAt !== null, platformRole: session.user.platformRole };
  }

  /** The header only selects a tenant. The membership row is what grants access. */
  private async resolveTenant(request: Request, auth: AuthContext): Promise<TenantContext> {
    const tenantId = request.get(TENANT_HEADER);
    if (!tenantId) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'TENANT_REQUIRED', `Send the ${TENANT_HEADER} header.`);
    }
    const membership = isUUID(tenantId)
      ? await this.prisma.tenantMembership.findUnique({
          where: { tenantId_userId: { tenantId, userId: auth.userId }, status: 'ACTIVE' },
          select: {
            id: true,
            tenantId: true,
            allBranches: true,
            roles: { select: { role: true } },
            branches: { select: { branchId: true } },
            tenant: { select: { status: true } },
            employee: { select: { status: true, branches: { select: { branchId: true } } } },
          },
        })
      : null;
    // Same answer for "does not exist" and "not yours", so tenant IDs cannot be probed.
    if (!membership) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'TENANT_ACCESS_DENIED', 'You do not have access to this business.');
    }
    if (membership.tenant.status !== 'ACTIVE') {
      throw new ApiException(HttpStatus.FORBIDDEN, 'TENANT_SUSPENDED', 'This business account is not active.');
    }
    const roles = membership.roles.map((r) => r.role);
    const { employee } = membership;
    let branchIds: string[] | null = null;
    if (!roles.includes('SALON_OWNER')) {
      if (roles.includes('SALON_MANAGER')) {
        if (!membership.allBranches) branchIds = membership.branches.map((b) => b.branchId);
      } else {
        // Deactivating a staff profile also stops a login that depends on it.
        if (employee && employee.status !== 'ACTIVE') {
          throw new ApiException(HttpStatus.FORBIDDEN, 'STAFF_INACTIVE', 'Your staff profile is not active.');
        }
        branchIds = employee?.branches.map((b) => b.branchId) ?? [];
      }
    }
    return { tenantId: membership.tenantId, membershipId: membership.id, roles, branchIds };
  }
}
