import { applyDecorators, createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthContext, TenantContext } from './access.types.js';
import type { Permission } from './permissions.js';

export const ACCESS = 'access';
export const TENANT_HEADER = 'X-Tenant-Id';

export type AccessRule = { kind: 'public' } | { kind: 'visitor' } | { kind: 'user' } | { kind: 'platform' } | { kind: 'tenant'; permission: Permission };
const access = (rule: AccessRule) => SetMetadata(ACCESS, rule);

/** Anyone may call this. */
export const Public = () => access({ kind: 'public' });

/** Anyone may call this. Someone who is signed in is recognized. */
export const PublicOrSignedIn = () => applyDecorators(access({ kind: 'visitor' }), ApiBearerAuth());

/** Any signed-in user may call this. It must only touch that user's own data. */
export const SignedIn = () => applyDecorators(access({ kind: 'user' }), ApiBearerAuth());

/** Super Admins only. Gives no access to tenant endpoints. Every change must be audited. */
export const SuperAdmin = () => applyDecorators(access({ kind: 'platform' }), ApiBearerAuth());

/** Requires an active membership of the selected tenant whose roles grant the permission. */
export const RequirePermission = (permission: Permission) =>
  applyDecorators(
    access({ kind: 'tenant', permission }),
    ApiBearerAuth(),
    ApiHeader({ name: TENANT_HEADER, required: true, description: 'Selected tenant. Checked against your membership.' }),
  );

const fromRequest = <K extends 'auth' | 'tenant'>(key: K) =>
  createParamDecorator((_: unknown, context: ExecutionContext) => {
    const value = context.switchToHttp().getRequest<Request>()[key];
    if (!value) throw new Error(`The route's access decorator does not provide "${key}"`);
    return value;
  });

export const CurrentAuth = fromRequest('auth') as () => ParameterDecorator;
export const CurrentTenant = fromRequest('tenant') as () => ParameterDecorator;
/** Null for a visitor. */
export const VisitorAuth = createParamDecorator(
  (_: unknown, context: ExecutionContext): AuthContext | null => context.switchToHttp().getRequest<Request>().auth ?? null,
);
export type { AuthContext, TenantContext };
