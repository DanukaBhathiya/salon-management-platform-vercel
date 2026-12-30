import type { Logger } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';

const TIMEOUT_MS = 3_000;

/** Never throws or blocks for long: a queue outage must not break the request. */
export async function addJobSafely<T>(queue: Queue<T>, logger: Logger, name: string, data: T, options: JobsOptions): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      (queue as Queue).add(name, data, options),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out')), TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    logger.error(`Could not queue ${name}`, error instanceof Error ? error.stack : undefined);
  } finally {
    clearTimeout(timer);
  }
}
