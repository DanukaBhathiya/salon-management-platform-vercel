import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { WORKER_SILENT_MS, WORKER_STATUS_KEY, type WorkerStatus } from '../queue/worker-status.js';
import { RedisService } from '../redis/redis.service.js';
import type { OperationsDto, ReadinessDto } from './health.dto.js';

const LATE_MS = 15 * 60_000;
const ATTEMPTS_MS = 30 * 60_000;
/** This many refusals and no success mean that the email provider does not work. */
const REFUSED = 5;

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async check(): Promise<ReadinessDto> {
    const [database, redis] = await Promise.all([
      this.probe('database', () => this.prisma.$queryRaw`SELECT 1`),
      this.probe('redis', () => this.redis.client.ping()),
    ]);
    const status = database === 'up' && redis === 'up' ? 'ok' : 'unavailable';
    return { status, database, redis, timestamp: new Date().toISOString() };
  }

  async operations(now = Date.now()): Promise<OperationsDto> {
    const [status, late, attempts] = await Promise.all([
      this.redis.client.get(WORKER_STATUS_KEY).then((value) => (value ? (JSON.parse(value) as WorkerStatus) : null)),
      // A retry moves the time ahead, so a message this late was not even tried.
      this.prisma.notification.count({ where: { status: 'PENDING', nextAttemptAt: { lt: new Date(now - LATE_MS) } }, take: 1 }),
      this.prisma.notificationAttempt.groupBy({ by: ['succeeded'], where: { createdAt: { gt: new Date(now - ATTEMPTS_MS) } }, _count: true }),
    ]);
    const count = (succeeded: boolean) => attempts.find((a) => a.succeeded === succeeded)?._count ?? 0;
    const refused = count(true) === 0 && count(false) >= REFUSED;
    const check = (ok: boolean) => (ok ? 'ok' : 'failing');
    const worker = check(status !== null && status.at > now - WORKER_SILENT_MS);
    const jobs = check(!status?.failing);
    const emails = check(late === 0 && !refused && !status?.slow);
    const ok = worker === 'ok' && jobs === 'ok' && emails === 'ok';
    if (!ok) this.logger.error(`Operations check failed: ${JSON.stringify({ worker, jobs, emails })}`);
    return { status: ok ? 'ok' : 'unavailable', worker, jobs, emails, timestamp: new Date(now).toISOString() };
  }

  /** Clients only see up/down; the cause goes to the server log. */
  private async probe(name: string, run: () => PromiseLike<unknown>): Promise<'up' | 'down'> {
    try {
      await run();
      return 'up';
    } catch (error) {
      this.logger.error(`Readiness check failed for ${name}`, error instanceof Error ? error.stack : undefined);
      return 'down';
    }
  }
}
