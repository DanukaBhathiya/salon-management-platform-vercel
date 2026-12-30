import type { Queue } from 'bullmq';

/** Written every minute by the worker, and read by GET /health/operations. */
export const WORKER_STATUS_KEY = 'worker:status';
export const WORKER_SILENT_MS = 5 * 60_000;

export interface WorkerStatus {
  at: number;
  /** A background job failed for good in the last hour. */
  failing: boolean;
  /** Account emails have waited too long. */
  slow: boolean;
}

const HOUR = 3_600_000;
const SLOW_MS = 10 * 60_000;
/** One mistyped address is normal. Several failures in an hour are not. */
const MAIL_FAILURES = 3;

export async function readQueues(accountMail: Queue, others: Queue[], now = Date.now()): Promise<WorkerStatus> {
  const failures = async (queue: Queue) => (await queue.getFailed(0, MAIL_FAILURES - 1)).filter((job) => (job.finishedOn ?? 0) > now - HOUR).length;
  const [mailFailures, [oldest], ...counts] = await Promise.all([failures(accountMail), accountMail.getJobs('waiting', 0, 0, true), ...others.map(failures)]);
  return {
    at: now,
    failing: mailFailures >= MAIL_FAILURES || counts.some((count) => count > 0),
    slow: oldest !== undefined && oldest.timestamp < now - SLOW_MS,
  };
}
