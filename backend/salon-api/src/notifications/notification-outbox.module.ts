import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { NOTIFICATION_QUEUE } from '../queue/queue.constants.js';
import { NotificationOutbox } from './notification-outbox.js';

@Module({
  imports: [BullModule.registerQueue({ name: NOTIFICATION_QUEUE })],
  providers: [NotificationOutbox],
  exports: [NotificationOutbox],
})
export class NotificationOutboxModule {}
