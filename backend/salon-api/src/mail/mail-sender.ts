import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { WorkerEnv } from '../config/env.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** The same for every attempt, so that receivers can recognize a repeat. */
  id?: string;
}

/** The provider's own text can contain the address, so only the code may be logged or stored. */
export function mailErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code.slice(0, 60) : 'UNKNOWN';
}

/** The provider boundary. Replace the bound implementation to change provider. */
export abstract class MailSender {
  /** Returns the provider's reference for the message. */
  abstract send(message: MailMessage): Promise<string | null>;
}

/** Works with any provider that offers SMTP. */
@Injectable()
export class SmtpMailSender extends MailSender implements OnApplicationShutdown {
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(config: ConfigService<WorkerEnv, true>) {
    super();
    this.transport = createTransport({
      url: config.get<string>('SMTP_URL'),
      // A stuck provider must not hold a worker for minutes.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    this.from = config.get<string>('MAIL_FROM');
  }

  async send({ id, ...message }: MailMessage): Promise<string | null> {
    const { response } = (await this.transport.sendMail({
      from: this.from,
      ...message,
      ...(id ? { messageId: `<${id}@salon-platform>` } : {}),
    })) as { response?: string };
    return response?.slice(0, 200) ?? null;
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}
