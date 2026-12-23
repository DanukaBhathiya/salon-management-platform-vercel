import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { ActionTokenPurpose } from '../generated/prisma/enums.js';
import { ACCOUNT_MAIL_QUEUE } from '../queue/queue.constants.js';

/** Holds an ID only. The worker creates the secret link, so it never reaches Redis. */
export interface AccountMailJob {
  userId: string;
}

const ENQUEUE_TIMEOUT_MS = 3_000;

@Injectable()
export class AccountMailQueue {
  private readonly logger = new Logger(AccountMailQueue.name);

  constructor(@InjectQueue(ACCOUNT_MAIL_QUEUE) private readonly queue: Queue<AccountMailJob>) {}

  /** Never throws or blocks for long: a queue outage must not break the request. */
  async enqueue(purpose: ActionTokenPurpose, userId: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.queue.add(
          purpose,
          { userId },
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
      this.logger.error(`Could not queue ${purpose} email`, error instanceof Error ? error.stack : undefined);
    } finally {
      clearTimeout(timer);
    }
  }
}
