import type { TenantRole } from '../generated/prisma/enums.js';

export interface AuthContext {
  userId: string;
  sessionId: string;
  emailVerified: boolean;
}

/** Proof of a checked, active membership. Only AccessGuard creates it. */
export interface TenantContext {
  tenantId: string;
  membershipId: string;
  roles: TenantRole[];
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
    tenant?: TenantContext;
  }
}
