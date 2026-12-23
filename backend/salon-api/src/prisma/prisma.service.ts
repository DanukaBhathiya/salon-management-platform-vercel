import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { BaseEnv } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

/** Connects lazily on first query, which keeps serverless cold starts short. */
@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(config: ConfigService<BaseEnv, true>) {
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
        max: config.get('DATABASE_POOL_MAX', { infer: true }),
        connectionTimeoutMillis: 5_000,
      }),
    });
  }

  // Runs after HTTP requests and BullMQ jobs have drained (onModuleDestroy would not).
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
