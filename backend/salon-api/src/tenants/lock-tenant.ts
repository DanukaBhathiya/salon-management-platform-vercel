import type { Prisma } from '../generated/prisma/client.js';

/** Serializes changes that depend on the state of the whole tenant, until the transaction ends. */
export const lockTenant = async (tx: Prisma.TransactionClient, tenantId: string): Promise<void> => {
  await tx.$queryRaw`SELECT 1 FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
};
