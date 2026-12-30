import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ACTIVE_STATUSES } from './status.js';

/** Call with the tenant locked, so that no booking can be added at the same moment. */
export async function assertNoUpcoming(
  tx: Prisma.TransactionClient,
  where: { tenantId: string; branchId?: string; employeeId?: string },
  message: string,
): Promise<void> {
  const found = await tx.appointment.findFirst({
    where: { ...where, status: { in: [...ACTIVE_STATUSES] }, endsAt: { gt: new Date() } },
    select: { id: true },
  });
  if (found) throw new ApiException(HttpStatus.CONFLICT, 'HAS_UPCOMING_APPOINTMENTS', message);
}
