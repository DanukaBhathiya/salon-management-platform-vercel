import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiException } from '../common/exceptions/api.exception.js';
import { toLocalTime } from '../common/time/zoned-time.js';
import { normalizeEmail } from '../common/validation/email.js';
import type { ApiEnv } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AvailabilityDto, AvailabilityQuery, CreateBookingDto, CustomerAppointmentQuery, CustomerBookingDto, CustomerBookingPageDto, NewAvailabilityQuery, NewBookingDto, RescheduleDto } from './appointment.dto.js';
import { actionNotAllowed, appointmentNotFound, ITEMS, searchFor, toItemDto } from './appointments.service.js';
import { type Actor, BookingEngine } from './booking-engine.js';
import { bookingToken, isBookingToken } from './reference.js';
import { ACTIVE_STATUSES, customerMayChange } from './status.js';

const INCLUDE = {
  branch: { select: { id: true, name: true, address: true, city: true, phone: true } },
  employee: { select: { id: true, fullName: true, isPublic: true } },
  items: ITEMS,
  tenant: { select: { name: true, status: true, timezone: true, salon: true } },
} satisfies Prisma.AppointmentInclude;
type Row = Prisma.AppointmentGetPayload<{ include: typeof INCLUDE }>;

/** How a customer proves that a booking is theirs. */
export type BookingKey = { userId: string; id: string } | { reference: string; token: string | undefined };

/** Bookings as customers make and see them. */
@Injectable()
export class CustomerBookingsService {
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: BookingEngine,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.secret = config.get<string>('BOOKING_LINK_SECRET');
  }

  async availability(slug: string, query: NewAvailabilityQuery): Promise<AvailabilityDto> {
    const { tenantId, tenant, ...rules } = await this.publishedSalon(this.prisma, slug);
    const { branchId } = query;
    const { serviceIds } = query;
    const { length } = await this.engine.services(this.prisma, { tenantId, branchId, serviceIds, publicOnly: true });
    return this.engine.availability(
      { tenantId, timezone: tenant.timezone, branchId, serviceIds, employeeId: query.employeeId ?? null, length, rules },
      query.date,
      rules.slotMinutes,
    );
  }

  async create(dto: CreateBookingDto, userId: string | null): Promise<NewBookingDto> {
    const { branchId, serviceIds, employeeId, requestId } = dto;
    const { tenantId } = await this.publishedSalon(this.prisma, dto.salonSlug);
    const id = await this.engine.transaction(tenantId, async (tx) => {
      const existing = await tx.appointment.findUnique({ where: { tenantId_requestId: { tenantId, requestId } }, select: { id: true } });
      if (existing) return existing.id;

      const { tenant, ...rules } = await this.publishedSalon(tx, dto.salonSlug);
      const { services, length } = await this.engine.services(tx, { tenantId, branchId, serviceIds, publicOnly: true });
      const contact = { fullName: dto.fullName, phone: dto.phone, email: dto.email && normalizeEmail(dto.email) };
      return this.engine.create(tx, {
        search: { tenantId, timezone: tenant.timezone, branchId, serviceIds, employeeId, length, rules },
        startsAt: dto.startsAt,
        services,
        currency: tenant.currency,
        status: rules.autoConfirm ? 'CONFIRMED' : 'PENDING',
        source: 'ONLINE',
        actor: customer(userId),
        requestId,
        customerId: await this.customerFor(tx, tenantId, userId, contact),
        contact,
        sendReminder: dto.sendReminder,
        customerNote: dto.note,
      });
    });
    const row = await this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    return { ...this.toDto(row), token: bookingToken(this.secret, id) };
  }

  async list(userId: string, { page, pageSize, when }: CustomerAppointmentQuery): Promise<CustomerBookingPageDto> {
    const upcoming = { endsAt: { gt: new Date() }, status: { in: [...ACTIVE_STATUSES] } };
    const where: Prisma.AppointmentWhereInput = {
      customer: { userId },
      ...(when === 'upcoming' ? upcoming : { NOT: upcoming }),
    };
    const direction = when === 'upcoming' ? 'asc' : 'desc';
    const [rows, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ startsAt: direction }, { id: direction }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return { items: rows.map((row) => this.toDto(row)), page, pageSize, total };
  }

  async get(key: BookingKey): Promise<CustomerBookingDto> {
    return this.toDto(await this.find(this.prisma, key));
  }

  async rescheduleAvailability(key: BookingKey, query: AvailabilityQuery): Promise<AvailabilityDto> {
    const appointment = await this.find(this.prisma, key);
    const { salon, timezone } = salonOf(appointment);
    return this.engine.availability(searchFor(appointment, timezone, query.employeeId ?? null, salon), query.date, salon.slotMinutes);
  }

  cancel(key: BookingKey, userId: string | null, reason: string | null): Promise<CustomerBookingDto> {
    return this.change(key, (tx, appointment) => this.engine.changeStatus(tx, appointment, 'CANCELLED', customer(userId), reason));
  }

  reschedule(key: BookingKey, userId: string | null, dto: RescheduleDto): Promise<CustomerBookingDto> {
    return this.change(key, async (tx, appointment) => {
      const { salon, timezone } = salonOf(appointment);
      // A salon that confirms bookings itself has only agreed to the earlier time.
      const status = salon.autoConfirm ? appointment.status : 'PENDING';
      await this.engine.move(tx, appointment, searchFor(appointment, timezone, dto.employeeId, salon), dto.startsAt, status, customer(userId));
    });
  }

  private async change(key: BookingKey, work: (tx: Prisma.TransactionClient, appointment: Row) => Promise<void>): Promise<CustomerBookingDto> {
    const { tenantId } = await this.find(this.prisma, key);
    return this.engine.transaction(tenantId, async (tx) => {
      const appointment = await this.find(tx, key);
      const { tenant, salon } = salonOf(appointment);
      if (tenant.status !== 'ACTIVE') throw actionNotAllowed();
      if (!customerMayChange(appointment.status, appointment.startsAt, salon.changeNoticeMinutes, new Date())) {
        throw new ApiException(HttpStatus.CONFLICT, 'BOOKING_LOCKED', 'This booking can no longer be changed online. Contact the salon.');
      }
      await work(tx, appointment);
      return this.toDto(await this.find(tx, key));
    });
  }

  /** The same answer for a wrong reference and a wrong token, so references cannot be tested. */
  private async find(db: Prisma.TransactionClient, key: BookingKey): Promise<Row> {
    if ('userId' in key) {
      const own = await db.appointment.findFirst({ where: { id: key.id, customer: { userId: key.userId } }, include: INCLUDE });
      if (!own) throw appointmentNotFound();
      return own;
    }
    const row = await db.appointment.findUnique({ where: { reference: key.reference }, include: INCLUDE });
    if (!row || !key.token || !isBookingToken(this.secret, row.id, key.token)) throw appointmentNotFound();
    return row;
  }

  private async publishedSalon(db: Prisma.TransactionClient, slug: string) {
    const salon = await db.salon.findFirst({
      where: { slug, publishedAt: { not: null }, tenant: { status: 'ACTIVE' } },
      select: {
        tenantId: true,
        slotMinutes: true,
        minNoticeMinutes: true,
        maxAdvanceDays: true,
        autoConfirm: true,
        tenant: { select: { timezone: true, currency: true } },
      },
    });
    if (!salon) throw new ApiException(HttpStatus.NOT_FOUND, 'SALON_NOT_FOUND', 'The salon was not found.');
    return salon;
  }

  /**
   * A guest only typed this phone number, so it never links the booking to a
   * customer who has an account, and never changes what the salon has stored.
   */
  private async customerFor(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string | null,
    contact: { fullName: string; phone: string; email: string | null },
  ): Promise<string> {
    if (userId) {
      const saved = await tx.customer.upsert({
        where: { tenantId_userId: { tenantId, userId } },
        create: { tenantId, userId, ...contact },
        update: contact,
        select: { id: true },
      });
      return saved.id;
    }
    const known = await tx.customer.findFirst({
      where: { tenantId, userId: null, phone: contact.phone },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return known?.id ?? (await tx.customer.create({ data: { tenantId, ...contact }, select: { id: true } })).id;
  }

  private toDto(row: Row): CustomerBookingDto {
    const { salon, timezone, tenant } = salonOf(row);
    const { name, address, city, phone } = row.branch;
    return {
      id: row.id,
      reference: row.reference,
      status: row.status,
      salon: { name: tenant.name, slug: salon.publishedAt ? salon.slug : null, phone: salon.phone },
      branch: { name, address, city, phone },
      staffName: row.employee.isPublic ? row.employee.fullName : null,
      startsAt: toLocalTime(row.startsAt, timezone),
      endsAt: toLocalTime(row.endsAt, timezone),
      timezone,
      items: row.items.map(toItemDto),
      totalPrice: row.totalPrice.toFixed(2),
      currency: row.currency,
      note: row.customerNote,
      canChange: tenant.status === 'ACTIVE' && customerMayChange(row.status, row.startsAt, salon.changeNoticeMinutes, new Date()),
      changeUntil: toLocalTime(new Date(row.startsAt.getTime() - salon.changeNoticeMinutes * 60_000), timezone),
    };
  }
}

const customer = (userId: string | null): Actor => ({ kind: 'CUSTOMER', userId });

function salonOf({ tenant }: Row) {
  if (!tenant.salon) throw new Error('Tenant has no salon');
  return { tenant, salon: tenant.salon, timezone: tenant.timezone };
}
