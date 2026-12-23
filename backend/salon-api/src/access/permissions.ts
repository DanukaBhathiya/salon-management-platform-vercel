import type { TenantRole } from '../generated/prisma/enums.js';

/**
 * The tenant permission matrix. Documented in docs/SECURITY.md.
 * SUPER_ADMIN is deliberately absent: it gives no access to tenant endpoints.
 */
export const ROLE_PERMISSIONS = {
  SALON_OWNER: ['tenant:read', 'tenant:update', 'member:read', 'member:manage'],
  SALON_MANAGER: ['tenant:read', 'member:read'],
  EMPLOYEE: ['tenant:read'],
} as const satisfies Record<TenantRole, readonly string[]>;

export type Permission = (typeof ROLE_PERMISSIONS)[TenantRole][number];

export const hasPermission = (roles: readonly TenantRole[], permission: Permission): boolean =>
  roles.some((role) => (ROLE_PERMISSIONS[role] as readonly Permission[]).includes(permission));
