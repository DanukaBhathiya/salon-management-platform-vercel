import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { bookingToken } from '../appointments/reference.js';
import { singleLine } from '../common/text.js';
import type { WorkerEnv } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MailSender } from '../mail/mail-sender.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isStillTrue, write } from './messages.js';

/** Longer than any provider call can take, so two workers never send the same message. */
const LEASE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 6;
/** 1, 4, 16, 64, then 256 minutes. */
const backoffMs = (attempt: number) => 60_000 * 4 ** (attempt - 1);

const INCLUDE = {
  appointment: {
    include: {
      items: { orderBy: { position: 'asc' }, select: { serviceName: true } },
      branch: { select: { address: true, city: true, phone: true } },
      customer: { select: { userId: true } },
      tenant: { select: { name: true, status: true, timezone: true, salon: { select: { phone: true } } } },
    },
  },
} satisfies Prisma.NotificationInclude;
type Message = Prisma.NotificationGetPayload<{ include: typeof INCLUDE }>;

/** Sends one recorded message. Safe to call at any time and more than once. */
@Injectable()
export class NotificationDelivery {
  private readonly logger = new Logger(NotificationDelivery.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailSender,
    private readonly config: ConfigService<WorkerEnv, true>,
  ) {}

  /** Messages that are due, including those that never reached the queue. */
  due(limit = 200): Promise<{ id: string; nextAttemptAt: Date }[]> {
    return this.prisma.notification.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } },
      select: { id: true, nextAttemptAt: true },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
    });
  }

  async deliver(id: string): Promise<void> {
    const now = new Date();
    // Claims the message: only one caller can match this condition.
    const { count } = await this.prisma.notification.updateMany({
      where: { id, status: 'PENDING', nextAttemptAt: { lte: now } },
      data: { nextAttemptAt: new Date(now.getTime() + LEASE_MS), attemptCount: { increment: 1 } },
    });
    if (count === 0) return;
    const message = await this.prisma.notification.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    const { appointment, event, attemptCount } = message;
    const to = appointment.contactEmail;
    if (!to || appointment.tenant.status !== 'ACTIVE' || !isStillTrue(event, message, appointment, now)) {
      await this.prisma.notification.update({ where: { id }, data: { status: 'SKIPPED' } });
      return;
    }
    // A crash during earlier attempts can use them all up.
    if (attemptCount > MAX_ATTEMPTS) {
      await this.prisma.notification.update({ where: { id }, data: { status: 'FAILED' } });
      return;
    }

    let providerReference: string | null;
    try {
      providerReference = await this.mail.send({ id, to, ...write(event, this.facts(message)) });
    } catch (error) {
      await this.failed(message, error);
      return;
    }
    await this.prisma.$transaction([
      this.prisma.notification.update({ where: { id }, data: { status: 'SENT', sentAt: new Date() } }),
      this.prisma.notificationAttempt.create({
        data: { tenantId: message.tenantId, notificationId: id, succeeded: true, providerReference },
      }),
    ]);
  }

  private async failed({ id, tenantId, attemptCount }: Message, error: unknown): Promise<void> {
    const code = (error as { code?: unknown } | null)?.code;
    const errorCode = typeof code === 'string' ? code.slice(0, 60) : 'UNKNOWN';
    const final = attemptCount >= MAX_ATTEMPTS;
    this.logger.error(`Notification ${id} attempt ${attemptCount} failed (${errorCode})${final ? ', giving up' : ''}`);
    await this.prisma.$transaction([
      this.prisma.notification.update({
        where: { id },
        data: final ? { status: 'FAILED' } : { nextAttemptAt: new Date(Date.now() + backoffMs(attemptCount)) },
      }),
      this.prisma.notificationAttempt.create({ data: { tenantId, notificationId: id, succeeded: false, errorCode } }),
    ]);
  }

  private facts({ appointment: a }: Message) {
    const { tenant, branch } = a;
    const web = this.config.get<string>('WEB_APP_URL');
    const when = new Intl.DateTimeFormat('en-GB', {
      timeZone: tenant.timezone,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(a.startsAt);
    return {
      salon: singleLine(tenant.name),
      phone: branch.phone ?? tenant.salon?.phone ?? null,
      address: singleLine(`${branch.address}, ${branch.city}`),
      when,
      services: singleLine(a.items.map((i) => i.serviceName).join(', ')),
      reference: a.reference,
      status: a.status,
      link: a.customer.userId
        ? `${web}/account/bookings/${a.id}`
        : `${web}/bookings/${a.reference}#token=${bookingToken(this.config.get<string>('BOOKING_LINK_SECRET'), a.id)}`,
    };
  }
}
