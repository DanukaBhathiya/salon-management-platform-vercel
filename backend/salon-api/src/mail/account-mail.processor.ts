import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job } from 'bullmq';
import { generateToken, hashToken } from '../auth/tokens.js';
import type { WorkerEnv } from '../config/env.js';
import type { ActionTokenPurpose } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ACCOUNT_MAIL_QUEUE } from '../queue/queue.constants.js';
import type { AccountMailJob } from './account-mail.queue.js';
import { MailSender } from './mail-sender.js';

const MAIL: Record<ActionTokenPurpose, { minutes: number; path: string; subject: string; body: (link: string) => string }> = {
  EMAIL_VERIFICATION: {
    minutes: 24 * 60,
    path: '/verify-email',
    subject: 'Confirm your email address',
    body: (link) =>
      `Confirm your email address using this link. It works for 24 hours.\n\n${link}\n\nIf you did not create this account, ignore this email.`,
  },
  PASSWORD_RESET: {
    minutes: 30,
    path: '/reset-password',
    subject: 'Reset your password',
    body: (link) =>
      `Choose a new password using this link. It works for 30 minutes.\n\n${link}\n\nIf you did not ask for this, ignore this email. Your password has not changed.`,
  },
};

@Processor(ACCOUNT_MAIL_QUEUE)
export class AccountMailProcessor extends WorkerHost {
  private readonly logger = new Logger(AccountMailProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: MailSender,
    private readonly config: ConfigService<WorkerEnv, true>,
  ) {
    super();
  }

  async process(job: Job<AccountMailJob>): Promise<void> {
    const purpose = job.name as ActionTokenPurpose;
    const mail = MAIL[purpose];
    const { userId } = job.data;
    // Checked now, not when queued: the account may have changed since.
    const user = await this.prisma.user.findUnique({ where: { id: userId, status: 'ACTIVE' } });
    if (!user || (purpose === 'EMAIL_VERIFICATION' && user.emailVerifiedAt)) return;

    // A retry makes a new token, because the raw one is never stored anywhere.
    const token = generateToken();
    await this.prisma.actionToken.create({
      data: { userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + mail.minutes * 60_000) },
    });
    // After "#", so that the token is not sent to servers or saved in their logs.
    const link = `${this.config.get<string>('WEB_APP_URL')}${mail.path}#token=${token}`;
    await this.sender.send({ to: user.email, subject: mail.subject, text: mail.body(link) });
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<AccountMailJob> | undefined, error: Error): void {
    this.logger.error(`${job?.name} email attempt ${job?.attemptsMade} failed for user ${job?.data.userId}: ${error.message}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error(`Worker error: ${error.message}`);
  }
}
