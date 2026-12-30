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
  /** The branches this person may work with, or null for all of them. */
  branchIds: string[] | null;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
    tenant?: TenantContext;
  }
}
