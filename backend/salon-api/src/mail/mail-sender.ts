import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { WorkerEnv } from '../config/env.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/** The provider boundary. Replace the bound implementation to change provider. */
export abstract class MailSender {
  abstract send(message: MailMessage): Promise<void>;
}

/** Works with any provider that offers SMTP. */
@Injectable()
export class SmtpMailSender extends MailSender implements OnApplicationShutdown {
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(config: ConfigService<WorkerEnv, true>) {
    super();
    this.transport = createTransport(config.get<string>('SMTP_URL'));
    this.from = config.get<string>('MAIL_FROM');
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, ...message });
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}
