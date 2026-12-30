import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { visibleAppointments, visibleCustomers } from '../appointments/appointments.service.js';
import { ACTIVE_STATUSES } from '../appointments/status.js';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { escapeLike } from '../common/text.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CustomerDetailsDto, CustomerPageDto, CustomerQuery } from './customer.dto.js';

const SELECT = { id: true, fullName: true, phone: true, email: true } as const;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: TenantContext, { q, page, pageSize }: CustomerQuery): Promise<CustomerPageDto> {
    const where: Prisma.CustomerWhereInput = { AND: [visibleCustomers(tenant), ...(q ? [matching(q)] : [])] };
    const [items, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        select: SELECT,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return { items, page, pageSize, total };
  }

  async get(tenant: TenantContext, id: string): Promise<CustomerDetailsDto> {
    const customer = await this.prisma.customer.findFirst({
      where: { AND: [{ id }, visibleCustomers(tenant)] },
      select: { ...SELECT, note: true },
    });
    if (!customer) throw notFound();
    const where: Prisma.AppointmentWhereInput = { AND: [{ customerId: id }, visibleAppointments(tenant)] };
    const [groups, upcoming] = await Promise.all([
      this.prisma.appointment.groupBy({ by: ['status'], where, _count: true }),
      this.prisma.appointment.count({ where: { ...where, status: { in: [...ACTIVE_STATUSES] }, endsAt: { gt: new Date() } } }),
    ]);
    const count = (status: string) => groups.find((g) => g.status === status)?._count ?? 0;
    return { ...customer, completed: count('COMPLETED'), cancelled: count('CANCELLED'), noShows: count('NO_SHOW'), upcoming };
  }

  async setNote(tenant: TenantContext, actorUserId: string, id: string, note: string | null): Promise<CustomerDetailsDto> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.customer.updateMany({ where: { AND: [{ id }, visibleCustomers(tenant)] }, data: { note } });
      if (count === 0) throw notFound();
      // Without the text, which may be sensitive.
      await this.audit.record(tx, {
        action: 'customer.note_changed',
        tenantId: tenant.tenantId,
        actorUserId,
        targetType: 'customer',
        targetId: id,
      });
    });
    return this.get(tenant, id);
  }

  /** For a customer who asks to be forgotten. Prices and times stay for the salon's records. */
  async erase({ tenantId }: TenantContext, actorUserId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Booking for this customer needs the row too, so it cannot happen at the same time.
      const found = await tx.$queryRaw<unknown[]>`SELECT 1 FROM customers WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
      if (found.length === 0) throw notFound();
      const where = { tenantId, customerId: id };
      const upcoming = await tx.appointment.count({ where: { ...where, status: { in: [...ACTIVE_STATUSES] }, endsAt: { gt: new Date() } } });
      if (upcoming > 0) {
        throw new ApiException(HttpStatus.CONFLICT, 'UPCOMING_APPOINTMENTS', 'This customer has upcoming appointments. Complete or cancel them first.');
      }
      await tx.customer.update({ where: { id }, data: { userId: null, fullName: ERASED_NAME, phone: null, email: null, note: null } });
      await tx.appointment.updateMany({
        where,
        data: { contactName: ERASED_NAME, contactPhone: null, contactEmail: null, customerNote: null, staffNote: null },
      });
      await tx.appointmentStatusHistory.updateMany({ where: { tenantId, appointment: { customerId: id }, reason: { not: null } }, data: { reason: null } });
      await this.audit.record(tx, { action: 'customer.erased', tenantId, actorUserId, targetType: 'customer', targetId: id });
    });
  }
}

const ERASED_NAME = 'Deleted customer';

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, 'CUSTOMER_NOT_FOUND', 'The customer was not found.');

function matching(q: string): Prisma.CustomerWhereInput {
  const contains = { contains: escapeLike(q), mode: 'insensitive' } as const;
  // Numbers are stored as +94771234567, but people type 077 123 4567.
  const digits = q.replace(/\D/g, '').replace(/^0/, '');
  const phone = digits.length >= 3 && !/[a-z]/i.test(q) ? [{ phone: { contains: digits } }] : [];
  return { OR: [{ fullName: contains }, { email: contains }, ...phone] };
}
