import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { NOTIFICATION_QUEUE } from '../queue/queue.constants.js';
import { NotificationDelivery } from './notification-delivery.js';
import { DELIVER_JOB, type NotificationJob, NotificationOutbox } from './notification-outbox.js';

const SWEEP_JOB = 'sweep';

@Processor(NOTIFICATION_QUEUE, { concurrency: 5 })
export class NotificationProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    @InjectQueue(NOTIFICATION_QUEUE) private readonly queue: Queue,
    private readonly delivery: NotificationDelivery,
    private readonly outbox: NotificationOutbox,
  ) {
    super();
  }

  /** One schedule, however many workers start. */
  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SWEEP_JOB,
      { every: 60_000 },
      { name: SWEEP_JOB, opts: { removeOnComplete: true, removeOnFail: { count: 24 } } },
    );
  }

  async process(job: Job<NotificationJob>): Promise<void> {
    if (job.name === DELIVER_JOB) return this.delivery.deliver(job.data.notificationId);
    // Retries, and messages whose job was lost.
    await this.outbox.enqueue(await this.delivery.due());
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(`Notification job ${job?.name} (${job?.id}) failed: ${error.message}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error(`Worker error: ${error.message}`);
  }
}
