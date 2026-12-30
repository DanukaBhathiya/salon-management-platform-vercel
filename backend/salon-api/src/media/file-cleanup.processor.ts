import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { FILE_CLEANUP_QUEUE } from '../queue/queue.constants.js';
import { StorageProvider } from '../storage/storage-provider.js';
import { cleanUpFiles } from './file-cleanup.js';

@Processor(FILE_CLEANUP_QUEUE)
export class FileCleanupProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(FileCleanupProcessor.name);

  constructor(
    @InjectQueue(FILE_CLEANUP_QUEUE) private readonly queue: Queue,
    private readonly prisma: PrismaService,
    private readonly storage: StorageProvider,
  ) {
    super();
  }

  /** One schedule, however many workers start. */
  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'hourly',
      { every: 3_600_000 },
      { opts: { removeOnComplete: { count: 24 }, removeOnFail: { count: 24 } } },
    );
  }

  async process(): Promise<void> {
    const count = await cleanUpFiles(this.prisma, this.storage);
    if (count > 0) this.logger.log(`Cleaned up ${count} files`);
  }

  @OnWorkerEvent('failed')
  onFailed(_job: unknown, error: Error): void {
    this.logger.error(`File cleanup failed: ${error.message}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error(`Worker error: ${error.message}`);
  }
}
