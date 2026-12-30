import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Prisma } from '../generated/prisma/client.js';
import type { NotificationEvent } from '../generated/prisma/enums.js';
import { addJobSafely } from '../queue/add-job.js';
import { NOTIFICATION_QUEUE } from '../queue/queue.constants.js';
import { hasFeature } from '../subscriptions/entitlements.js';

/** Holds an ID only, so no personal data reaches Redis. */
export interface NotificationJob {
  notificationId: string;
}
export const DELIVER_JOB = 'deliver';
export interface Queued {
  id: string;
  nextAttemptAt: Date;
}

/**
 * "record" writes messages in the caller's transaction. "enqueue" runs after it commits.
 * If enqueueing fails, the worker still finds the message in PostgreSQL.
 */
@Injectable()
export class NotificationOutbox {
  private readonly logger = new Logger(NotificationOutbox.name);

  constructor(@InjectQueue(NOTIFICATION_QUEUE) private readonly queue: Queue<NotificationJob>) {}

  async record(
    tx: Prisma.TransactionClient,
    { tenantId, appointmentId, event, key }: { tenantId: string; appointmentId: string; event: NotificationEvent; key: string },
  ): Promise<Queued[]> {
    const { startsAt, status, contactEmail, sendReminder, tenant } = await tx.appointment.findUniqueOrThrow({
      where: { tenantId_id: { tenantId, id: appointmentId } },
      select: {
        startsAt: true,
        status: true,
        contactEmail: true,
        sendReminder: true,
        tenant: { select: { salon: { select: { reminderHours: true } } } },
      },
    });
    if (!contactEmail) return [];
    const now = new Date();
    const message = (event: NotificationEvent, dedupeKey: string, nextAttemptAt: Date) => ({
      tenantId,
      appointmentId,
      event,
      dedupeKey,
      nextAttemptAt,
      channel: 'EMAIL' as const,
      appointmentStartsAt: startsAt,
    });
    const data = [message(event, key, now)];
    const hours = tenant.salon?.reminderHours ?? 0;
    const remindAt = new Date(startsAt.getTime() - hours * 3_600_000);
    // Someone who books later than that does not need a reminder.
    if (status === 'CONFIRMED' && sendReminder && hours > 0 && remindAt > now && (await hasFeature(tx, tenantId, 'REMINDERS'))) {
      data.push(message('REMINDER', `${appointmentId}:reminder:${startsAt.toISOString()}`, remindAt));
    }
    return tx.notification.createManyAndReturn({ data, skipDuplicates: true, select: { id: true, nextAttemptAt: true } });
  }

  async enqueue(messages: Queued[]): Promise<void> {
    await Promise.all(
      messages.map(({ id, nextAttemptAt }) =>
        addJobSafely(this.queue, this.logger, DELIVER_JOB, { notificationId: id }, {
          // A message can be waiting only once.
          jobId: id,
          delay: Math.max(0, nextAttemptAt.getTime() - Date.now()),
          // PostgreSQL keeps the outcome, and a finished job must not block a later attempt.
          removeOnComplete: true,
          removeOnFail: true,
        }),
      ),
    );
  }
}
