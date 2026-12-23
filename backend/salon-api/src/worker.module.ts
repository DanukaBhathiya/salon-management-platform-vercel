import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueOptions } from 'bullmq';
import { AppConfigModule } from './config/config.module.js';
import type { Env } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SYSTEM_QUEUE } from './queue/queue.constants.js';
import { SystemProcessor } from './queue/system.processor.js';

/** Background jobs. Runs as a persistent process, separately from the API. */
@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Pick<QueueOptions, 'connection'> => ({
        // BullMQ workers require unlimited retries on their blocking connection.
        connection: { url: config.get<string>('REDIS_URL'), maxRetriesPerRequest: null },
      }),
    }),
    BullModule.registerQueue({ name: SYSTEM_QUEUE }),
  ],
  providers: [SystemProcessor],
})
export class WorkerModule {}
