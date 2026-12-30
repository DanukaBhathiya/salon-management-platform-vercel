import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { TenantContext } from './access.types.js';

type Scope = Pick<TenantContext, 'branchIds'>;

/** For records that are themselves branches. */
export const visibleBranch = ({ branchIds }: Scope) => (branchIds ? { id: { in: branchIds } } : {});

/** For records linked to branches: at least one must be in scope. */
export const linkedToVisibleBranch = ({ branchIds }: Scope) =>
  branchIds ? { branches: { some: { branchId: { in: branchIds } } } } : {};

/**
 * Changing a record affects every branch it is linked to, so all of them must be
 * in scope. A limited user may not touch, or create, a record without a branch.
 */
export function assertMayChange({ branchIds }: Scope, linked: string[]): void {
  if (branchIds && (linked.length === 0 || linked.some((id) => !branchIds.includes(id)))) {
    throw new ApiException(HttpStatus.FORBIDDEN, 'BRANCH_ACCESS_DENIED', 'This includes a branch you do not manage.');
  }
}

/** For records shared by the whole business. */
export const assertUnlimited = (scope: Scope): void => assertMayChange(scope, []);
