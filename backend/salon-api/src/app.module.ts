import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisModule } from './redis/redis.module.js';

/** HTTP API. Must never register a BullMQ processor: it runs on Vercel Functions. */
@Module({ imports: [AppConfigModule, PrismaModule, RedisModule, HealthModule] })
export class AppModule {}
