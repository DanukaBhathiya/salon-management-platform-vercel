import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import type { ReadinessDto } from './health.dto.js';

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
