import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { ActionTokenPurpose } from '../generated/prisma/enums.js';
import { addJobSafely } from '../queue/add-job.js';
import { ACCOUNT_MAIL_QUEUE } from '../queue/queue.constants.js';

/** Holds an ID only. The worker creates the secret link, so it never reaches Redis. */
export type AccountMailJob = { userId: string } | { invitationId: string };
export const INVITATION_JOB = 'INVITATION';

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

  private add(name: string, data: AccountMailJob): Promise<void> {
    return addJobSafely(this.queue, this.logger, name, data, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: { age: 86_400 },
      removeOnFail: { age: 7 * 86_400 },
    });
  }
}
