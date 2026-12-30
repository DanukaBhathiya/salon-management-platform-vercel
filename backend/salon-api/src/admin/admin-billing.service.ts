import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { ApiException, invalidField } from '../common/exceptions/api.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { loadBillingSettings, saveBillingSettings } from '../subscriptions/billing-settings.js';
import { toInvoiceDto, toPlanDto } from '../subscriptions/subscription.dto.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import type { AdminInvoiceDto, AdminInvoicePageDto, AdminPlanDto, PaymentQuery, SavePlanDto, SettingsDto } from './admin.dto.js';

const PLAN = { _count: { select: { subscriptions: true } } } satisfies Prisma.PlanInclude;
const INVOICE = { tenant: { select: { name: true } }, payment: true } satisfies Prisma.InvoiceInclude;

const planDto = (row: Prisma.PlanGetPayload<{ include: typeof PLAN }>): AdminPlanDto => ({
  ...toPlanDto(row),
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  businesses: row._count.subscriptions,
});
const invoiceDto = (row: Prisma.InvoiceGetPayload<{ include: typeof INVOICE }>): AdminInvoiceDto => ({
  ...toInvoiceDto(row),
  tenantId: row.tenantId,
  tenantName: row.tenant.name,
  reference: row.payment?.reference ?? null,
  paidAt: row.payment?.createdAt.toISOString() ?? null,
});

@Injectable()
export class AdminBillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  async plans(): Promise<AdminPlanDto[]> {
    const rows = await this.prisma.plan.findMany({ include: PLAN, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    return rows.map(planDto);
  }

  createPlan(actorUserId: string, dto: SavePlanDto): Promise<AdminPlanDto> {
    return this.savePlan(actorUserId, 'platform.plan_created', dto, false, (tx) => tx.plan.create({ data: { ...dto }, include: PLAN }));
  }

  /** Limits and features change at once for every business on the plan. Paid prices do not. */
  async updatePlan(actorUserId: string, id: string, dto: SavePlanDto): Promise<AdminPlanDto> {
    const plan = await this.prisma.plan.findUnique({ where: { id } });
    if (!plan) throw new ApiException(HttpStatus.NOT_FOUND, 'PLAN_NOT_FOUND', 'The plan was not found.');
    return this.savePlan(actorUserId, 'platform.plan_updated', dto, plan.isDefault, (tx) =>
      tx.plan.update({ where: { id }, data: { ...dto }, include: PLAN }),
    );
  }

  private async savePlan(
    actorUserId: string,
    action: string,
    dto: SavePlanDto,
    isDefault: boolean,
    write: (tx: Prisma.TransactionClient) => Promise<Prisma.PlanGetPayload<{ include: typeof PLAN }>>,
  ): Promise<AdminPlanDto> {
    const free = Number(dto.price) === 0;
    if (isDefault && !free) throw invalidField('price', 'The default plan must be free');
    if (isDefault && !dto.isActive) throw invalidField('isActive', 'The default plan must stay available');
    if (isDefault && dto.trialDays > 0) throw invalidField('trialDays', 'The default plan needs no trial');
    if (!isDefault && free) throw invalidField('price', 'Only the default plan can be free');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await write(tx);
        await this.audit.record(tx, { action, actorUserId, targetType: 'plan', targetId: row.id, metadata: { ...dto } });
        return planDto(row);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw invalidField('name', 'Another plan has this name');
      }
      throw error;
    }
  }

  async invoices({ status, page, pageSize }: PaymentQuery): Promise<AdminInvoicePageDto> {
    const where = { status };
    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({ where, include: INVOICE, orderBy: { number: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.invoice.count({ where }),
    ]);
    return { items: rows.map(invoiceDto), page, pageSize, total };
  }

  recordPayment(actorUserId: string, id: string, reference: string): Promise<AdminInvoiceDto> {
    return this.changeInvoice(actorUserId, 'platform.payment_recorded', id, { reference }, (tx, tenantId) =>
      this.subscriptions.recordPayment(tx, tenantId, id, actorUserId, reference),
    );
  }

  voidInvoice(actorUserId: string, id: string, reason: string): Promise<AdminInvoiceDto> {
    return this.changeInvoice(actorUserId, 'platform.invoice_voided', id, { reason }, async (tx, tenantId) => {
      await lockTenant(tx, tenantId);
      const { count } = await tx.invoice.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'VOID' } });
      if (count === 0) throw new ApiException(HttpStatus.CONFLICT, 'INVOICE_NOT_OPEN', 'This invoice is already paid or void.');
    });
  }

  private async changeInvoice(
    actorUserId: string,
    action: string,
    id: string,
    metadata: Prisma.InputJsonObject,
    work: (tx: Prisma.TransactionClient, tenantId: string) => Promise<void>,
  ): Promise<AdminInvoiceDto> {
    const invoice = await this.prisma.invoice.findUnique({ where: { id }, select: { tenantId: true } });
    if (!invoice) throw new ApiException(HttpStatus.NOT_FOUND, 'INVOICE_NOT_FOUND', 'The invoice was not found.');
    const { tenantId } = invoice;
    return this.prisma.$transaction(async (tx) => {
      await work(tx, tenantId);
      await this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'invoice', targetId: id, metadata });
      return invoiceDto(await tx.invoice.findUniqueOrThrow({ where: { id }, include: INVOICE }));
    });
  }

  settings(): Promise<SettingsDto> {
    return loadBillingSettings(this.prisma);
  }

  saveSettings(actorUserId: string, { graceDays, paymentInstructions }: SettingsDto): Promise<SettingsDto> {
    return this.prisma.$transaction(async (tx) => {
      const targetId = await saveBillingSettings(tx, { graceDays, paymentInstructions });
      await this.audit.record(tx, {
        action: 'platform.settings_updated',
        actorUserId,
        targetType: 'system_setting',
        targetId,
        metadata: { graceDays },
      });
      return loadBillingSettings(tx);
    });
  }
}
