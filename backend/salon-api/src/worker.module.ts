import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueOptions } from 'bullmq';
import { appConfig } from './config/config.module.js';
import { WorkerEnv } from './config/env.js';
import { AccountMailProcessor } from './mail/account-mail.processor.js';
import { FileCleanupProcessor } from './media/file-cleanup.processor.js';
import { MailSender, SmtpMailSender } from './mail/mail-sender.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ACCOUNT_MAIL_QUEUE, FILE_CLEANUP_QUEUE, SYSTEM_QUEUE } from './queue/queue.constants.js';
import { SystemProcessor } from './queue/system.processor.js';
import { StorageModule } from './storage/storage.module.js';

/** Background jobs. Runs as a persistent process, separately from the API. */
@Module({
  imports: [
    appConfig(WorkerEnv),
    PrismaModule,
    StorageModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>): Pick<QueueOptions, 'connection'> => ({
        // BullMQ workers require unlimited retries on their blocking connection.
        connection: { url: config.get<string>('REDIS_URL'), maxRetriesPerRequest: null },
      }),
    }),
    BullModule.registerQueue({ name: SYSTEM_QUEUE }, { name: ACCOUNT_MAIL_QUEUE }, { name: FILE_CLEANUP_QUEUE }),
  ],
  providers: [SystemProcessor, AccountMailProcessor, FileCleanupProcessor, { provide: MailSender, useClass: SmtpMailSender }],
})
export class WorkerModule {}
