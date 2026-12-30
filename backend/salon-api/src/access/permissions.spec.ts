import { describe, expect, it } from 'vitest';
import type { TenantRole } from '../generated/prisma/enums.js';
import { hasPermission, type Permission } from './permissions.js';

// Written out in full so that any change to the matrix must be deliberate.
const MATRIX: [Permission, TenantRole[]][] = [
  ['tenant:read', ['SALON_OWNER', 'SALON_MANAGER', 'EMPLOYEE']],
  ['tenant:update', ['SALON_OWNER']],
  ['member:read', ['SALON_OWNER', 'SALON_MANAGER']],
  ['member:manage', ['SALON_OWNER']],
  ['salon:read', ['SALON_OWNER', 'SALON_MANAGER', 'EMPLOYEE']],
  ['salon:update', ['SALON_OWNER']],
  ['salon:publish', ['SALON_OWNER']],
  ['branch:read', ['SALON_OWNER', 'SALON_MANAGER', 'EMPLOYEE']],
  ['branch:manage', ['SALON_OWNER']],
  ['service:read', ['SALON_OWNER', 'SALON_MANAGER', 'EMPLOYEE']],
  ['service:manage', ['SALON_OWNER', 'SALON_MANAGER']],
  ['employee:read', ['SALON_OWNER', 'SALON_MANAGER']],
  ['employee:manage', ['SALON_OWNER', 'SALON_MANAGER']],
  ['schedule:read-own', ['SALON_OWNER', 'SALON_MANAGER', 'EMPLOYEE']],
  ['appointment:read', ['SALON_OWNER', 'SALON_MANAGER', 'EMPLOYEE']],
  ['appointment:progress', ['SALON_OWNER', 'SALON_MANAGER', 'EMPLOYEE']],
  ['appointment:manage', ['SALON_OWNER', 'SALON_MANAGER']],
  ['customer:read', ['SALON_OWNER', 'SALON_MANAGER']],
  ['customer:manage', ['SALON_OWNER', 'SALON_MANAGER']],
  ['report:read', ['SALON_OWNER', 'SALON_MANAGER']],
  ['audit:read', ['SALON_OWNER']],
  ['subscription:manage', ['SALON_OWNER']],
  ['customer:erase', ['SALON_OWNER']],
];
const ROLES: TenantRole[] = ['SALON_OWNER', 'SALON_MANAGER', 'EMPLOYEE'];

describe('permission matrix', () => {
  it.each(MATRIX)('%s', (permission, allowed) => {
    expect(ROLES.filter((role) => hasPermission([role], permission))).toEqual(allowed);
  });

  it('combines the permissions of several roles', () => {
    expect(hasPermission(['EMPLOYEE', 'SALON_MANAGER'], 'member:read')).toBe(true);
  });

  it('grants nothing without a role', () => {
    expect(hasPermission([], 'tenant:read')).toBe(false);
  });
});
