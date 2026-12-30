import { Module } from '@nestjs/common';
import { AccountMailQueueModule } from '../mail/account-mail-queue.module.js';
import { InvitationsController } from './invitations.controller.js';
import { InvitationsService } from './invitations.service.js';

@Module({ imports: [AccountMailQueueModule], controllers: [InvitationsController], providers: [InvitationsService] })
export class InvitationsModule {}
