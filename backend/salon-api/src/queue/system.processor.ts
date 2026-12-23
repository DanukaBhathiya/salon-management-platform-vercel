import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { PING_JOB, SYSTEM_QUEUE } from './queue.constants.js';

export interface PingResult {
  database: 'up';
  processedAt: string;
}

/** Diagnostic jobs that prove the queue, worker and database work together. */
@Processor(SYSTEM_QUEUE)
export class SystemProcessor extends WorkerHost {
  private readonly logger = new Logger(SystemProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job): Promise<PingResult> {
    if (job.name !== PING_JOB) throw new Error(`Unknown job: ${job.name}`);
    await this.prisma.$queryRaw`SELECT 1`;
    return { database: 'up', processedAt: new Date().toISOString() };
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job): void {
    this.logger.log(`Completed ${job.name} (${job.id})`);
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
