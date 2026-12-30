import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessGuard } from '../access/access.guard.js';
import { AccountMailQueueModule } from '../mail/account-mail-queue.module.js';
import { AccessTokenService } from './access-token.service.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [AccountMailQueueModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccountDeletionService,
    PasswordService,
    SessionService,
    AccessTokenService,
    // Applies to every route in the application, not only this module.
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AuthModule {}
