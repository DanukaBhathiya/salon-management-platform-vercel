import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ACCOUNT_MAIL_QUEUE } from '../queue/queue.constants.js';
import { AccountMailQueue } from './account-mail.queue.js';

@Module({
  imports: [BullModule.registerQueue({ name: ACCOUNT_MAIL_QUEUE })],
  providers: [AccountMailQueue],
  exports: [AccountMailQueue],
})
export class AccountMailQueueModule {}
