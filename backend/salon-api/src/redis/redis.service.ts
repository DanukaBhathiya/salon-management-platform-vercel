import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { BaseEnv } from '../config/env.js';

/** Fail-fast client for API requests. BullMQ workers use their own connections. */
@Injectable()
export class RedisService implements OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);
  readonly client: Redis;

  constructor(config: ConfigService<BaseEnv, true>) {
    this.client = new Redis(config.get('REDIS_URL', { infer: true }), {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 3_000,
      commandTimeout: 3_000,
    });
    this.client.on('error', (error: Error) => this.logger.warn(`Redis connection error: ${error.message}`));
  }

  onApplicationShutdown(): void {
    this.client.disconnect();
  }
}
