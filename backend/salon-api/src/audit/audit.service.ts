import { Injectable } from '@nestjs/common';
import { getRequestContext } from '../common/logging/request-context.js';
import type { Prisma } from '../generated/prisma/client.js';

export interface AuditEntry {
  action: string;
  actorUserId: string;
  tenantId?: string;
  targetType: string;
  targetId: string;
  /** Never put secrets or unnecessary personal data here. */
  metadata?: Prisma.InputJsonObject;
}

@Injectable()
export class AuditService {
  /** Takes the caller's transaction, so an action and its record succeed or fail together. */
  async record(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
    await tx.auditLog.create({ data: { ...entry, requestId: getRequestContext()?.requestId } });
  }
}
