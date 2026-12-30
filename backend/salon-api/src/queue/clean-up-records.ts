import type { PrismaService } from '../prisma/prisma.service.js';

const BATCH = 1_000;
/** How long records are kept after they stop being useful. See docs/PRIVACY.md before changing them. */
const KEEP_DAYS = { sessions: 30, tokens: 30, invitations: 90, notifications: 180 } as const;

/** Deletes in small steps, so that it never blocks others for long. */
async function inBatches(find: () => Promise<{ id: string }[]>, remove: (ids: string[]) => Promise<unknown>): Promise<number> {
  let total = 0;
  for (;;) {
    const ids = (await find()).map((row) => row.id);
    if (ids.length > 0) await remove(ids);
    total += ids.length;
    if (ids.length < BATCH) return total;
  }
}

export async function cleanUpRecords(prisma: PrismaService, now = new Date()): Promise<Record<keyof typeof KEEP_DAYS, number>> {
  const before = (kind: keyof typeof KEEP_DAYS) => ({ lt: new Date(now.getTime() - KEEP_DAYS[kind] * 86_400_000) });
  const page = { select: { id: true }, take: BATCH } as const;
  const sessions = await inBatches(
    () => prisma.session.findMany({ where: { OR: [{ expiresAt: before('sessions') }, { revokedAt: before('sessions') }] }, ...page }),
    (ids) => prisma.session.deleteMany({ where: { id: { in: ids } } }),
  );
  const tokens = await inBatches(
    () => prisma.actionToken.findMany({ where: { expiresAt: before('tokens') }, ...page }),
    (ids) => prisma.actionToken.deleteMany({ where: { id: { in: ids } } }),
  );
  // They hold an email address. Whether one was accepted is in the audit log.
  const invitations = await inBatches(
    () => prisma.invitation.findMany({ where: { expiresAt: before('invitations') }, ...page }),
    (ids) => prisma.invitation.deleteMany({ where: { id: { in: ids } } }),
  );
  const notifications = await inBatches(
    () => prisma.notification.findMany({ where: { status: { not: 'PENDING' }, nextAttemptAt: before('notifications') }, ...page }),
    (ids) =>
      prisma.$transaction([
        prisma.notificationAttempt.deleteMany({ where: { notificationId: { in: ids } } }),
        prisma.notification.deleteMany({ where: { id: { in: ids } } }),
      ]),
  );
  return { sessions, tokens, invitations, notifications };
}
