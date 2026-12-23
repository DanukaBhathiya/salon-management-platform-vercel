import { Queue, QueueEvents } from 'bullmq';
import { PING_JOB, SYSTEM_QUEUE } from './queue.constants.js';

/** Enqueues one ping and waits for a running worker to finish it. */
export async function pingWorker(url: string, timeoutMs = 10_000): Promise<unknown> {
  const queue = new Queue(SYSTEM_QUEUE, { connection: { url } });
  const events = new QueueEvents(SYSTEM_QUEUE, { connection: { url, maxRetriesPerRequest: null } });
  try {
    await events.waitUntilReady();
    const job = await queue.add(PING_JOB, {}, { removeOnComplete: { age: 60 }, removeOnFail: { age: 3600 } });
    return await job.waitUntilFinished(events, timeoutMs);
  } finally {
    await Promise.all([events.close(), queue.close()]);
  }
}

if (import.meta.main) {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL is required');
  console.log(JSON.stringify(await pingWorker(url)));
}
