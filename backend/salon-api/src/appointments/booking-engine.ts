import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import { addDays, startOfDate, toInstant, toLocalTime, weekdayOf } from '../common/time/zoned-time.js';
import { Prisma } from '../generated/prisma/client.js';
import type { AppointmentActor, AppointmentSource, AppointmentStatus, NotificationEvent } from '../generated/prisma/enums.js';
import { NotificationOutbox, type Queued } from '../notifications/notification-outbox.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import { candidateStarts, chooseLeastBusy, intersect, instantAt, isFree, type Length, merge, type Person, type Range, toRanges } from './availability.js';
import type { AvailabilityDto } from './appointment.dto.js';
import { newReference } from './reference.js';
import { ACTIVE_STATUSES } from './status.js';

type Tx = Prisma.TransactionClient;
const MINUTE = 60_000;

/** The salon's rules for customers. Null when staff make the booking. */
export type OnlineRules = { slotMinutes: number; minNoticeMinutes: number; maxAdvanceDays: number } | null;

/** Who and where to look for free time. */
export interface Search {
  tenantId: string;
  timezone: string;
  branchId: string;
  serviceIds: string[];
  /** Null for any available person. */
  employeeId: string | null;
  length: Length;
  rules: OnlineRules;
  /** The appointment being moved: its own time is free, and its employee stays eligible. */
  moving?: { id: string; employeeId: string };
}

export interface Actor {
  kind: AppointmentActor;
  userId: string | null;
}

/** The other changes happen in the salon, so the customer already knows. */
const EVENTS: Partial<Record<AppointmentStatus, NotificationEvent>> = { CONFIRMED: 'CONFIRMED', CANCELLED: 'CANCELLED' };

export const slotUnavailable = () =>
  new ApiException(HttpStatus.CONFLICT, 'APPOINTMENT_SLOT_UNAVAILABLE', 'The selected time is no longer available. Choose another one.');

/** The database refused two overlapping appointments. */
const isOverlap = (error: unknown): boolean =>
  error instanceof Error && /appointments_no_overlap|23P01/.test(`${error.message} ${JSON.stringify((error as { meta?: unknown }).meta ?? '')}`);

/** Finds free time and writes appointments. Callers check who may do so. */
@Injectable()
export class BookingEngine {
  /** Messages recorded by a transaction that is still open. */
  private readonly recorded = new WeakMap<Tx, Queued[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: NotificationOutbox,
  ) {}

  /**
   * Bookings of one tenant run one after another. Schedules, services and other
   * bookings therefore cannot change between the check and the write.
   */
  async transaction<T>(tenantId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    const messages: Queued[] = [];
    let result: T;
    try {
      result = await this.prisma.$transaction(
        async (tx) => {
          this.recorded.set(tx, messages);
          await lockTenant(tx, tenantId);
          return work(tx);
        },
        { maxWait: 10_000, timeout: 10_000 },
      );
    } catch (error) {
      if (isOverlap(error)) throw slotUnavailable();
      throw error;
    }
    await this.outbox.enqueue(messages);
    return result;
  }

  /** Loads what is being booked. Price and duration only ever come from here. */
  async services(db: Tx, where: { tenantId: string; branchId: string; serviceIds: string[]; publicOnly: boolean }) {
    const { tenantId, branchId, publicOnly } = where;
    const serviceIds = where.serviceIds.map((id) => id.toLowerCase());
    const branch = await db.branch.findFirst({ where: { id: branchId, tenantId, status: 'ACTIVE' }, select: { id: true } });
    if (!branch) throw invalidField('branchId', 'Choose one of the branches');
    const rows = await db.service.findMany({
      where: {
        id: { in: serviceIds },
        tenantId,
        status: 'ACTIVE',
        branches: { some: { branchId } },
        ...(publicOnly ? { isPublic: true } : {}),
      },
    });
    if (rows.length !== serviceIds.length) throw invalidField('serviceIds', 'Choose from the services at this branch');
    // In the order they were chosen.
    const services = serviceIds.map((id) => rows.find((r) => r.id === id)!);
    const length: Length = {
      durationMs: services.reduce((sum, s) => sum + s.durationMinutes, 0) * MINUTE,
      // Buffers are for preparing and cleaning up, so they are not repeated between services.
      beforeMs: Math.max(...services.map((s) => s.bufferBeforeMinutes)) * MINUTE,
      afterMs: Math.max(...services.map((s) => s.bufferAfterMinutes)) * MINUTE,
    };
    return { services, length };
  }

  async availability(search: Search, date: string, stepMinutes: number): Promise<AvailabilityDto> {
    const { timezone, rules, length } = search;
    if (!startOfDate(date, timezone)) throw invalidField('date', 'Enter a valid date');
    const now = Date.now();
    const people = await this.people(this.prisma, search, date);
    const slots = candidateStarts(date, timezone, stepMinutes)
      .filter(({ local, at }) => this.isBookable(rules, local, at, now, timezone) && people.some((p) => isFree(p, at, length)))
      .map(({ local }) => local);
    return { date, timezone, slots };
  }

  /** Checks a chosen start again, and decides who does the appointment. */
  async assign(tx: Tx, search: Search, startsAt: string): Promise<{ employeeId: string; times: ReturnType<typeof timesOf> }> {
    const { timezone, rules, length } = search;
    const at = toInstant(startsAt, timezone);
    if (!at || toLocalTime(at, timezone) !== startsAt) throw invalidField('startsAt', 'Choose a valid date and time');
    if (!this.isBookable(rules, startsAt, at.getTime(), Date.now(), timezone)) throw slotUnavailable();
    const people = await this.people(tx, search, startsAt.slice(0, 10));
    const free = people.filter((p) => isFree(p, at.getTime(), length));
    const chosen = free.find((p) => p.id === search.moving?.employeeId) ?? chooseLeastBusy(free);
    if (!chosen) throw slotUnavailable();
    return { employeeId: chosen.id, times: timesOf(at.getTime(), length) };
  }

  async create(
    tx: Tx,
    booking: {
      search: Search;
      startsAt: string;
      services: Awaited<ReturnType<BookingEngine['services']>>['services'];
      currency: string;
      status: AppointmentStatus;
      source: AppointmentSource;
      actor: Actor;
      requestId: string;
      customerId: string;
      contact: { fullName: string; phone: string | null; email: string | null };
      sendReminder: boolean;
      customerNote?: string | null;
      staffNote?: string | null;
    },
  ): Promise<string> {
    const { search, services, currency, contact, actor, status } = booking;
    const { tenantId, branchId } = search;
    const { employeeId, times } = await this.assign(tx, search, booking.startsAt);
    const { id } = await tx.appointment.create({
      data: {
        tenantId,
        branchId,
        employeeId,
        customerId: booking.customerId,
        reference: newReference(),
        requestId: booking.requestId,
        status,
        source: booking.source,
        ...times,
        contactName: contact.fullName,
        contactPhone: contact.phone,
        contactEmail: contact.email,
        currency,
        totalPrice: services.reduce((sum, s) => sum.add(s.price), new Prisma.Decimal(0)),
        sendReminder: booking.sendReminder,
        customerNote: booking.customerNote,
        staffNote: booking.staffNote,
      },
      select: { id: true },
    });
    await tx.appointmentItem.createMany({
      data: services.map((s, position) => ({
        tenantId,
        appointmentId: id,
        serviceId: s.id,
        position,
        serviceName: s.name,
        durationMinutes: s.durationMinutes,
        price: s.price,
        currency,
      })),
    });
    await this.record(tx, { tenantId, appointmentId: id, fromStatus: null, toStatus: status, actor }, 'BOOKED');
    return id;
  }

  async changeStatus(
    tx: Tx,
    appointment: { id: string; tenantId: string; status: AppointmentStatus },
    toStatus: AppointmentStatus,
    actor: Actor,
    reason: string | null,
  ): Promise<void> {
    const { id, tenantId, status } = appointment;
    await tx.appointment.update({ where: { id }, data: { status: toStatus } });
    await this.record(tx, { tenantId, appointmentId: id, fromStatus: status, toStatus, actor, reason }, EVENTS[toStatus]);
  }

  /** Keeps the agreed services, prices and duration. */
  async move(
    tx: Tx,
    appointment: { id: string; status: AppointmentStatus; startsAt: Date },
    search: Search,
    startsAt: string,
    toStatus: AppointmentStatus,
    actor: Actor,
  ): Promise<void> {
    const { id, status } = appointment;
    const { employeeId, times } = await this.assign(tx, search, startsAt);
    await tx.appointment.update({ where: { id }, data: { employeeId, ...times, status: toStatus } });
    await this.record(tx, {
      tenantId: search.tenantId,
      appointmentId: id,
      fromStatus: status,
      toStatus,
      actor,
      previousStartsAt: appointment.startsAt,
    }, 'RESCHEDULED');
  }

  private async record(
    tx: Tx,
    { actor, ...entry }: Omit<Prisma.AppointmentStatusHistoryUncheckedCreateInput, 'actor' | 'actorUserId'> & { actor: Actor },
    event?: NotificationEvent,
  ): Promise<void> {
    const { id } = await tx.appointmentStatusHistory.create({
      data: { ...entry, actor: actor.kind, actorUserId: actor.userId },
      select: { id: true },
    });
    if (!event) return;
    const { tenantId, appointmentId } = entry;
    const messages = await this.outbox.record(tx, { tenantId, appointmentId, event, key: id });
    this.recorded.get(tx)?.push(...messages);
  }

  private isBookable(rules: OnlineRules, local: string, at: number, now: number, timezone: string): boolean {
    const today = toLocalTime(new Date(now), timezone).slice(0, 10);
    // Staff may record someone who walked in earlier today.
    if (!rules) return local.slice(0, 10) >= today;
    const [hours, minutes] = local.slice(11).split(':').map(Number) as [number, number];
    return (
      at >= now + rules.minNoticeMinutes * MINUTE &&
      local.slice(0, 10) <= addDays(today, rules.maxAdvanceDays) &&
      (hours * 60 + minutes) % rules.slotMinutes === 0
    );
  }

  /** The people who could do this on a date, with their free and busy time. */
  private async people(db: Tx, search: Search, date: string): Promise<Person[]> {
    const { tenantId, branchId, serviceIds, employeeId, timezone, length, moving, rules } = search;
    const weekday = weekdayOf(date);
    const from = instantAt(date, 0, timezone);
    const to = instantAt(date, 1440, timezone);
    const openingHours = await db.branchOpeningHours.findMany({
      where: { tenantId, branchId, weekday, branch: { status: 'ACTIVE' } },
    });
    if (openingHours.length === 0) return [];

    const canDoAll: Prisma.EmployeeWhereInput = {
      ...(rules ? { isPublic: true } : {}),
      AND: serviceIds.map((serviceId) => ({ services: { some: { serviceId } } })),
    };
    const employees = await db.employee.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        ...(employeeId ? { id: employeeId } : {}),
        branches: { some: { branchId } },
        OR: [canDoAll, ...(moving ? [{ id: moving.employeeId }] : [])],
      },
      select: {
        id: true,
        branches: { where: { branchId }, select: { workingHours: { where: { weekday }, include: { breaks: true } } } },
        leaves: { where: { startsAt: { lt: new Date(to) }, endsAt: { gt: new Date(from) } } },
        // At any branch: a person can only be in one place.
        appointments: {
          where: {
            status: { in: [...ACTIVE_STATUSES] },
            blockedFrom: { lt: new Date(to + length.afterMs) },
            blockedUntil: { gt: new Date(from - length.beforeMs) },
            ...(moving ? { id: { not: moving.id } } : {}),
          },
          select: { blockedFrom: true, blockedUntil: true },
        },
      },
    });

    const open = merge(openingHours.map((h) => ({ from: h.opensAt, to: h.closesAt })));
    const range = (start: Date, end: Date): Range => ({ from: start.getTime(), to: end.getTime() });
    return employees.map((employee) => {
      const hours = employee.branches.flatMap((b) => b.workingHours);
      const working = merge(hours.map((h) => ({ from: h.startsAt, to: h.endsAt })));
      const breaks = hours.flatMap((h) => h.breaks).map((b) => ({ from: b.startsAt, to: b.endsAt }));
      return {
        id: employee.id,
        windows: toRanges(intersect(open, working), date, timezone),
        away: [...toRanges(breaks, date, timezone), ...employee.leaves.map((l) => range(l.startsAt, l.endsAt))],
        booked: employee.appointments.map((a) => range(a.blockedFrom, a.blockedUntil)),
      };
    });
  }
}

const timesOf = (start: number, { durationMs, beforeMs, afterMs }: Length) => ({
  startsAt: new Date(start),
  endsAt: new Date(start + durationMs),
  blockedFrom: new Date(start - beforeMs),
  blockedUntil: new Date(start + durationMs + afterMs),
});
