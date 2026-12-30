import type { TenantRole } from '../generated/prisma/enums.js';

/**
 * The tenant permission matrix. Documented in docs/SECURITY.md.
 * Branch limits apply on top of it: see branch-scope.ts.
 * SUPER_ADMIN is deliberately absent: it gives no access to tenant endpoints.
 */
export const ROLE_PERMISSIONS = {
  SALON_OWNER: [
    'tenant:read',
    'tenant:update',
    'member:read',
    'member:manage',
    'salon:read',
    'salon:update',
    'salon:publish',
    'branch:read',
    'branch:manage',
    'service:read',
    'service:manage',
    'employee:read',
    'employee:manage',
    'schedule:read-own',
    'appointment:read',
    'appointment:progress',
    'appointment:manage',
    'customer:read',
    'customer:manage',
    'report:read',
    'audit:read',
    'subscription:manage',
    'customer:erase',
  ],
  SALON_MANAGER: [
    'tenant:read',
    'member:read',
    'salon:read',
    'branch:read',
    'service:read',
    'service:manage',
    'employee:read',
    'employee:manage',
    'schedule:read-own',
    'appointment:read',
    'appointment:progress',
    'appointment:manage',
    'customer:read',
    'customer:manage',
    'report:read',
  ],
  // Without appointment:manage, only the person's own appointments are included.
  EMPLOYEE: [
    'tenant:read',
    'salon:read',
    'branch:read',
    'service:read',
    'schedule:read-own',
    'appointment:read',
    'appointment:progress',
  ],
} as const satisfies Record<TenantRole, readonly string[]>;

export type Permission = (typeof ROLE_PERMISSIONS)[TenantRole][number];

export const hasPermission = (roles: readonly TenantRole[], permission: Permission): boolean =>
  roles.some((role) => (ROLE_PERMISSIONS[role] as readonly Permission[]).includes(permission));
