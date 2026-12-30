import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { cleanUpRecords } from './clean-up-records.js';
import { ACCOUNT_MAIL_QUEUE, FILE_CLEANUP_QUEUE, NOTIFICATION_QUEUE, PING_JOB, SYSTEM_QUEUE } from './queue.constants.js';
import { readQueues, WORKER_STATUS_KEY } from './worker-status.js';

const STATUS_JOB = 'status';
const CLEAN_UP_JOB = 'clean-up';

export interface PingResult {
  database: 'up';
  processedAt: string;
}

/** The worker's own upkeep, and test jobs that prove the queue, worker and database work together. */
@Processor(SYSTEM_QUEUE)
export class SystemProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(SystemProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @InjectQueue(SYSTEM_QUEUE) private readonly system: Queue,
    @InjectQueue(ACCOUNT_MAIL_QUEUE) private readonly accountMail: Queue,
    @InjectQueue(FILE_CLEANUP_QUEUE) private readonly files: Queue,
    @InjectQueue(NOTIFICATION_QUEUE) private readonly notifications: Queue,
  ) {
    super();
  }

  /** One schedule each, however many workers start. */
  async onApplicationBootstrap(): Promise<void> {
    const opts = { removeOnComplete: { count: 7 }, removeOnFail: { count: 24 } };
    await this.system.upsertJobScheduler(STATUS_JOB, { every: 60_000 }, { name: STATUS_JOB, opts });
    await this.system.upsertJobScheduler(CLEAN_UP_JOB, { pattern: '0 3 * * *', tz: 'Asia/Colombo' }, { name: CLEAN_UP_JOB, opts });
  }

  async process(job: Job): Promise<PingResult | void> {
    switch (job.name) {
      case PING_JOB:
        await this.prisma.$queryRaw`SELECT 1`;
        return { database: 'up', processedAt: new Date().toISOString() };
      case STATUS_JOB: {
        const status = await readQueues(this.accountMail, [this.system, this.files, this.notifications]);
        await this.redis.client.set(WORKER_STATUS_KEY, JSON.stringify(status));
        return;
      }
      case CLEAN_UP_JOB:
        this.logger.log(`Deleted old records: ${JSON.stringify(await cleanUpRecords(this.prisma))}`);
        return;
      default:
        throw new Error(`Unknown job: ${job.name}`);
    }
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job): void {
    if (job.name !== STATUS_JOB) this.logger.log(`Completed ${job.name} (${job.id})`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(`Failed ${job?.name} (${job?.id}): ${error.message}`);
  }

  // Without a listener, a Redis disconnect would be an unhandled 'error' event.
  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error(`Worker error: ${error.message}`);
  }
}
