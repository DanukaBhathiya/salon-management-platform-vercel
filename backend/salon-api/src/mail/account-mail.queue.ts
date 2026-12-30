import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { ActionTokenPurpose } from '../generated/prisma/enums.js';
import { ACCOUNT_MAIL_QUEUE } from '../queue/queue.constants.js';

/** Holds an ID only. The worker creates the secret link, so it never reaches Redis. */
export type AccountMailJob = { userId: string } | { invitationId: string };
export const INVITATION_JOB = 'INVITATION';

const ENQUEUE_TIMEOUT_MS = 3_000;

@Injectable()
export class AccountMailQueue {
  private readonly logger = new Logger(AccountMailQueue.name);

  constructor(@InjectQueue(ACCOUNT_MAIL_QUEUE) private readonly queue: Queue<AccountMailJob>) {}

  enqueue(purpose: ActionTokenPurpose, userId: string): Promise<void> {
    return this.add(purpose, { userId });
  }

  enqueueInvitation(invitationId: string): Promise<void> {
    return this.add(INVITATION_JOB, { invitationId });
  }

  /** Never throws or blocks for long: a queue outage must not break the request. */
  private async add(name: string, data: AccountMailJob): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.queue.add(
          name,
          data,
          {
            attempts: 5,
            backoff: { type: 'exponential', delay: 5_000 },
            removeOnComplete: { age: 86_400 },
            removeOnFail: { age: 7 * 86_400 },
          },
        ),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Timed out')), ENQUEUE_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      this.logger.error(`Could not queue ${name} email`, error instanceof Error ? error.stack : undefined);
    } finally {
      clearTimeout(timer);
    }
  }
}
