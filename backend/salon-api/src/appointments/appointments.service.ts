import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { hasPermission } from '../access/permissions.js';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import { addDays, startOfDate, toLocalTime } from '../common/time/zoned-time.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AppointmentDetailsDto, AppointmentDto, AppointmentPageDto, AppointmentQuery, AvailabilityDto, AvailabilityQuery, CreateAppointmentDto, NewAvailabilityQuery, RescheduleDto } from './appointment.dto.js';
import { type Actor, BookingEngine, type Search } from './booking-engine.js';
import { ACTIONS, isAllowed, PROGRESS_ACTIONS, type StatusAction, TARGET } from './status.js';

const MAX_DAYS = 42;
/** Minutes between the start times offered to staff, who may also enter any other time. */
const STAFF_STEP = 15;

export const ITEMS = { orderBy: { position: 'asc' } } as const;
const INCLUDE = {
  branch: { select: { id: true, name: true } },
  employee: { select: { id: true, fullName: true } },
  items: ITEMS,
} satisfies Prisma.AppointmentInclude;
type Row = Prisma.AppointmentGetPayload<{ include: typeof INCLUDE }>;

export const appointmentNotFound = () =>
  new ApiException(HttpStatus.NOT_FOUND, 'APPOINTMENT_NOT_FOUND', 'The appointment was not found.');
export const actionNotAllowed = () =>
  new ApiException(HttpStatus.CONFLICT, 'APPOINTMENT_ACTION_NOT_ALLOWED', 'This is not possible for the appointment as it is now.');

export const toItemDto = (item: { serviceName: string; durationMinutes: number; price: Prisma.Decimal }) => ({
  name: item.serviceName,
  durationMinutes: item.durationMinutes,
  price: item.price.toFixed(2),
});

const canManage = (tenant: TenantContext) => hasPermission(tenant.roles, 'appointment:manage');

/** Managers see their branches. Employees see only their own appointments. */
export const visibleAppointments = (tenant: TenantContext): Prisma.AppointmentWhereInput => ({
  tenantId: tenant.tenantId,
  ...(canManage(tenant)
    ? tenant.branchIds && { branchId: { in: tenant.branchIds } }
    : { employee: { membershipId: tenant.membershipId } }),
});

/** Describes an existing appointment to the engine, so that it can be moved. */
export const searchFor = (
  appointment: Row,
  timezone: string,
  employeeId: string | null,
  rules: Search['rules'],
): Search => ({
  tenantId: appointment.tenantId,
  timezone,
  branchId: appointment.branchId,
  serviceIds: appointment.items.map((i) => i.serviceId),
  employeeId,
  length: {
    durationMs: appointment.endsAt.getTime() - appointment.startsAt.getTime(),
    beforeMs: appointment.startsAt.getTime() - appointment.blockedFrom.getTime(),
    afterMs: appointment.blockedUntil.getTime() - appointment.endsAt.getTime(),
  },
  rules,
  moving: { id: appointment.id, employeeId: appointment.employeeId },
});

/** Appointments as the salon's staff work with them. */
/** A manager limited to some branches sees the people who booked there. */
export const visibleCustomers = (tenant: TenantContext): Prisma.CustomerWhereInput => ({
  tenantId: tenant.tenantId,
  ...(tenant.branchIds ? { appointments: { some: { branchId: { in: tenant.branchIds } } } } : {}),
});

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: BookingEngine,
    private readonly audit: AuditService,
  ) {}

  /** Newest first. */
  async listForCustomer(tenant: TenantContext, customerId: string, { page, pageSize }: PageQuery): Promise<AppointmentPageDto> {
    const where = { AND: [{ customerId }, visibleAppointments(tenant)] };
    const [timezone, rows, total] = await Promise.all([
      this.timezone(tenant),
      this.prisma.appointment.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return { items: rows.map((row) => this.toDto(tenant, row, timezone)), page, pageSize, total, timezone };
  }

  async list(tenant: TenantContext, query: AppointmentQuery): Promise<AppointmentPageDto> {
    const { page, pageSize, branchId, employeeId, status } = query;
    const timezone = await this.timezone(tenant);
    const from = startOfDate(query.from, timezone);
    const to = startOfDate(query.to, timezone) && startOfDate(addDays(query.to, 1), timezone);
    if (!from) throw invalidField('from', 'Enter a valid date');
    if (!to || query.to < query.from) throw invalidField('to', 'Enter a date that is not before the first day');
    if (query.to >= addDays(query.from, MAX_DAYS)) throw invalidField('to', `Choose at most ${MAX_DAYS} days`);
    const where: Prisma.AppointmentWhereInput = {
      AND: [visibleAppointments(tenant), { branchId, employeeId, status, startsAt: { gte: from, lt: to } }],
    };
    const [rows, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return { items: rows.map((row) => this.toDto(tenant, row, timezone)), page, pageSize, total, timezone };
  }

  get(tenant: TenantContext, id: string): Promise<AppointmentDetailsDto> {
    return this.details(this.prisma, tenant, id);
  }

  async availability(tenant: TenantContext, query: NewAvailabilityQuery): Promise<AvailabilityDto> {
    this.assertBranch(tenant, query.branchId);
    const { tenantId } = tenant;
    const { serviceIds } = query;
    const { length } = await this.engine.services(this.prisma, { tenantId, branchId: query.branchId, serviceIds, publicOnly: false });
    const search: Search = {
      tenantId,
      timezone: await this.timezone(tenant),
      branchId: query.branchId,
      serviceIds,
      employeeId: query.employeeId ?? null,
      length,
      rules: null,
    };
    return this.engine.availability(search, query.date, STAFF_STEP);
  }

  async rescheduleAvailability(tenant: TenantContext, id: string, query: AvailabilityQuery): Promise<AvailabilityDto> {
    const appointment = await this.find(this.prisma, tenant, id);
    const search = searchFor(appointment, await this.timezone(tenant), query.employeeId ?? null, null);
    return this.engine.availability(search, query.date, STAFF_STEP);
  }

  create(tenant: TenantContext, actorUserId: string, dto: CreateAppointmentDto): Promise<AppointmentDetailsDto> {
    this.assertBranch(tenant, dto.branchId);
    const { tenantId } = tenant;
    const { branchId, serviceIds, employeeId, requestId } = dto;
    return this.engine.transaction(tenantId, async (tx) => {
      const existing = await tx.appointment.findUnique({ where: { tenantId_requestId: { tenantId, requestId } }, select: { id: true } });
      if (existing) return this.details(tx, tenant, existing.id);

      const { timezone, currency } = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
      const { services, length } = await this.engine.services(tx, { tenantId, branchId, serviceIds, publicOnly: false });
      const contact = { fullName: dto.fullName, phone: dto.phone, email: dto.email };
      // Never someone with an account: they only typed this number, so it may be another person's.
      const known = dto.phone
        ? await tx.customer.findFirst({ where: { AND: [visibleCustomers(tenant), { userId: null, phone: dto.phone }] }, orderBy: { createdAt: 'asc' }, select: { id: true } })
        : null;
      const customer = known ?? (await tx.customer.create({ data: { tenantId, ...contact }, select: { id: true } }));
      const id = await this.engine.create(tx, {
        search: { tenantId, timezone, branchId, serviceIds, employeeId, length, rules: null },
        startsAt: dto.startsAt,
        services,
        currency,
        status: 'CONFIRMED',
        source: 'STAFF',
        actor: staff(actorUserId),
        requestId,
        customerId: customer.id,
        contact,
        sendReminder: dto.sendReminder,
        staffNote: dto.staffNote,
      });
      await this.audited(tx, 'create', tenantId, actorUserId, id);
      return this.details(tx, tenant, id);
    });
  }

  act(tenant: TenantContext, actorUserId: string, id: string, action: StatusAction, reason: string | null = null): Promise<AppointmentDetailsDto> {
    return this.engine.transaction(tenant.tenantId, async (tx) => {
      const appointment = await this.find(tx, tenant, id);
      if (!isAllowed(action, appointment.status, appointment.startsAt, new Date())) throw actionNotAllowed();
      await this.engine.changeStatus(tx, appointment, TARGET[action], staff(actorUserId), reason);
      await this.audited(tx, action, tenant.tenantId, actorUserId, id);
      return this.details(tx, tenant, id);
    });
  }

  reschedule(tenant: TenantContext, actorUserId: string, id: string, dto: RescheduleDto): Promise<AppointmentDetailsDto> {
    return this.engine.transaction(tenant.tenantId, async (tx) => {
      const appointment = await this.find(tx, tenant, id);
      if (!isAllowed('reschedule', appointment.status, appointment.startsAt, new Date())) throw actionNotAllowed();
      const { timezone } = await tx.tenant.findUniqueOrThrow({ where: { id: tenant.tenantId } });
      const search = searchFor(appointment, timezone, dto.employeeId, null);
      await this.engine.move(tx, appointment, search, dto.startsAt, appointment.status, staff(actorUserId));
      await this.audited(tx, 'reschedule', tenant.tenantId, actorUserId, id);
      return this.details(tx, tenant, id);
    });
  }

  async setStaffNote(tenant: TenantContext, id: string, staffNote: string | null): Promise<AppointmentDetailsDto> {
    await this.find(this.prisma, tenant, id);
    await this.prisma.appointment.update({ where: { id }, data: { staffNote } });
    return this.get(tenant, id);
  }

  /** Customers' own changes are in the appointment's history only. */
  private audited(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string, targetId: string): Promise<void> {
    return this.audit.record(tx, { action: `appointment.${action}`, tenantId, actorUserId, targetType: 'appointment', targetId });
  }

  private async find(db: Prisma.TransactionClient, tenant: TenantContext, id: string): Promise<Row> {
    const appointment = await db.appointment.findFirst({ where: { AND: [{ id }, visibleAppointments(tenant)] }, include: INCLUDE });
    if (!appointment) throw appointmentNotFound();
    return appointment;
  }

  private assertBranch({ branchIds }: TenantContext, branchId: string): void {
    if (branchIds && !branchIds.includes(branchId)) throw invalidField('branchId', 'Choose one of your branches');
  }

  private async timezone({ tenantId }: TenantContext): Promise<string> {
    return (await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true } })).timezone;
  }

  private async details(db: Prisma.TransactionClient, tenant: TenantContext, id: string): Promise<AppointmentDetailsDto> {
    const row = await db.appointment.findFirst({
      where: { AND: [{ id }, visibleAppointments(tenant)] },
      include: {
        ...INCLUDE,
        tenant: { select: { timezone: true } },
        notifications: { orderBy: [{ createdAt: 'asc' }, { nextAttemptAt: 'asc' }] },
        history: { include: { actorUser: { select: { fullName: true } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
    if (!row) throw appointmentNotFound();
    const { timezone } = row.tenant;
    return {
      ...this.toDto(tenant, row, timezone),
      timezone,
      messages: row.notifications.map((n) => ({ event: n.event, status: n.status, at: toLocalTime(n.sentAt ?? n.nextAttemptAt, timezone) })),
      history: row.history.map((h) => ({
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        previousStartsAt: h.previousStartsAt && toLocalTime(h.previousStartsAt, timezone),
        actor: h.actor,
        actorName: h.actorUser?.fullName ?? null,
        reason: h.reason,
        at: toLocalTime(h.createdAt, timezone),
      })),
    };
  }

  private toDto(tenant: TenantContext, row: Row, timezone: string): AppointmentDto {
    const manages = canManage(tenant);
    const now = new Date();
    const own: readonly string[] = PROGRESS_ACTIONS;
    return {
      id: row.id,
      reference: row.reference,
      status: row.status,
      source: row.source,
      startsAt: toLocalTime(row.startsAt, timezone),
      endsAt: toLocalTime(row.endsAt, timezone),
      branch: row.branch,
      employee: { id: row.employee.id, name: row.employee.fullName },
      customer: {
        id: row.customerId,
        name: row.contactName,
        phone: manages ? row.contactPhone : null,
        email: manages ? row.contactEmail : null,
      },
      items: row.items.map(toItemDto),
      totalPrice: row.totalPrice.toFixed(2),
      currency: row.currency,
      customerNote: row.customerNote,
      staffNote: row.staffNote,
      actions: ACTIONS.filter((a) => (manages || own.includes(a)) && isAllowed(a, row.status, row.startsAt, now)),
    };
  }
}

const staff = (userId: string): Actor => ({ kind: 'STAFF', userId });
