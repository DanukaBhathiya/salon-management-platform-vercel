import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job } from 'bullmq';
import { generateToken, hashToken } from '../auth/tokens.js';
import { singleLine } from '../common/text.js';
import type { WorkerEnv } from '../config/env.js';
import type { ActionTokenPurpose } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ACCOUNT_MAIL_QUEUE } from '../queue/queue.constants.js';
import type { AccountMailJob } from './account-mail.queue.js';
import { mailErrorCode, type MailMessage, MailSender } from './mail-sender.js';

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
    if ('invitationId' in job.data) return this.sendInvitation(job.data.invitationId);
    return this.sendAccountMail(job.name as ActionTokenPurpose, job.data.userId);
  }

  private async sendInvitation(id: string): Promise<void> {
    const token = generateToken();
    // Checked now: it may have been cancelled or accepted since. A retry replaces the token.
    const { count } = await this.prisma.invitation.updateMany({
      where: { id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { tokenHash: hashToken(token) },
    });
    if (count === 0) return;
    const invitation = await this.prisma.invitation.findUniqueOrThrow({
      where: { id },
      select: { email: true, tenant: { select: { name: true } } },
    });
    await this.send({
      to: invitation.email,
      subject: `Join ${singleLine(invitation.tenant.name)}`,
      text: `You have been invited to join ${singleLine(invitation.tenant.name)}. This link works for 7 days.\n\n${this.link('/accept-invitation', token)}\n\nIf you did not expect this, ignore this email.`,
    });
  }

  private async sendAccountMail(purpose: ActionTokenPurpose, userId: string): Promise<void> {
    const mail = MAIL[purpose];
    // Checked now, not when queued: the account may have changed since.
    const user = await this.prisma.user.findUnique({ where: { id: userId, status: 'ACTIVE' } });
    if (!user || (purpose === 'EMAIL_VERIFICATION' && user.emailVerifiedAt)) return;

    // A retry makes a new token, because the raw one is never stored anywhere.
    const token = generateToken();
    await this.prisma.actionToken.create({
      data: { userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + mail.minutes * 60_000) },
    });
    await this.send({ to: user.email, subject: mail.subject, text: mail.body(this.link(mail.path, token)) });
  }

  private async send(message: MailMessage): Promise<void> {
    try {
      await this.sender.send(message);
    } catch (error) {
      // Without the cause: its text can contain the address.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(`The email provider refused it (${mailErrorCode(error)})`);
    }
  }

  /** After "#", so that the token is not sent to servers or saved in their logs. */
  private link(path: string, token: string): string {
    return `${this.config.get<string>('WEB_APP_URL')}${path}#token=${token}`;
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<AccountMailJob> | undefined, error: Error): void {
    this.logger.error(`${job?.name} email attempt ${job?.attemptsMade} (${job?.id}) failed: ${error.message}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error(`Worker error: ${error.message}`);
  }
}
