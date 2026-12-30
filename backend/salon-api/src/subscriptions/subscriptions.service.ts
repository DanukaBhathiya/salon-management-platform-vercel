import { HttpStatus, Injectable } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import type { PageQuery } from '../common/api/pagination.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { Plan, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import { loadSubscription, usageOf } from './entitlements.js';
import { PaymentProvider } from './payment-provider.js';
import { addDuration, addPeriod, graceEnd } from './state.js';
import { type InvoicePageDto, type SubscriptionDto, toInvoiceDto, toPlanDto } from './subscription.dto.js';

type Tx = Prisma.TransactionClient;
type Loaded = Awaited<ReturnType<typeof loadSubscription>>;
const conflict = (code: string, message: string) => new ApiException(HttpStatus.CONFLICT, code, message);

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly payments: PaymentProvider,
  ) {}

  async invoices({ tenantId }: TenantContext, { page, pageSize }: PageQuery): Promise<InvoicePageDto> {
    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({ where: { tenantId }, orderBy: { number: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.invoice.count({ where: { tenantId } }),
    ]);
    return { items: rows.map(toInvoiceDto), page, pageSize, total };
  }

  /** Once per business, and only while no paid plan is running. */
  startTrial(tenant: TenantContext, actorUserId: string, planId: string): Promise<SubscriptionDto> {
    return this.change(tenant, planId, async (tx, plan, { subscription, plan: current }) => {
      if (plan.trialDays === 0 || subscription.trialUsedAt || !current.isDefault) {
        throw conflict('TRIAL_NOT_AVAILABLE', 'A free trial of this plan is not available.');
      }
      const now = new Date();
      await tx.subscription.update({
        where: { tenantId: tenant.tenantId },
        data: { planId, isTrial: true, endsAt: addDuration(now, plan.trialDays), trialUsedAt: now },
      });
      await this.record(tx, 'subscription.trial_started', tenant.tenantId, actorUserId, plan);
    });
  }

  /**
   * Orders one period of a paid plan, which starts when the invoice is paid.
   * The default plan costs nothing and applies at once, unless paid time is left.
   */
  choose(tenant: TenantContext, actorUserId: string, planId: string): Promise<SubscriptionDto> {
    const { tenantId } = tenant;
    return this.change(tenant, planId, async (tx, plan, { subscription, settings, state }) => {
      if (plan.isDefault) {
        if (subscription.planId === plan.id) throw conflict('PLAN_ALREADY_ACTIVE', 'You already have this plan.');
        if (state === 'ACTIVE') {
          throw conflict('PLAN_STILL_PAID', `Your plan is paid until it ends. After that, the ${plan.name} plan applies by itself.`);
        }
        await tx.subscription.update({ where: { tenantId }, data: { planId, isTrial: false, endsAt: null } });
        await tx.invoice.updateMany({ where: { tenantId, status: 'OPEN' }, data: { status: 'VOID' } });
        await this.record(tx, 'subscription.plan_changed', tenantId, actorUserId, plan);
        return;
      }
      if (subscription.planId === plan.id && !subscription.endsAt) throw conflict('PLAN_ALREADY_ACTIVE', 'You already have this plan.');
      if (!this.payments.instructions(settings)) {
        throw conflict('PAYMENT_NOT_AVAILABLE', 'Paid plans cannot be ordered at the moment. Contact support.');
      }
      // A business has one open invoice, for the plan it chose last.
      await tx.invoice.updateMany({ where: { tenantId, status: 'OPEN' }, data: { status: 'VOID' } });
      const { price: amount, name: planName, interval, currency } = plan;
      await tx.invoice.create({ data: { tenantId, planId, planName, interval, amount, currency } });
      await this.record(tx, 'subscription.plan_ordered', tenantId, actorUserId, plan);
    });
  }

  /** Marks an open invoice as paid and starts, or extends, the plan. */
  async recordPayment(tx: Tx, tenantId: string, invoiceId: string, actorUserId: string, reference: string): Promise<void> {
    await lockTenant(tx, tenantId);
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { tenantId_id: { tenantId, id: invoiceId } } });
    if (invoice.status !== 'OPEN') throw conflict('INVOICE_NOT_OPEN', 'This invoice is already paid or void.');
    const { subscription, state } = await loadSubscription(tx, tenantId);
    const { planId, amount, currency, interval } = invoice;
    // A renewal follows the current period, even when it is paid a little late. Another plan starts now.
    const renews = subscription.planId === planId && subscription.endsAt && (state === 'ACTIVE' || state === 'GRACE');
    const periodStart = renews ? subscription.endsAt! : new Date();
    const periodEnd = addPeriod(periodStart, interval);
    await tx.payment.create({
      data: { tenantId, invoiceId, method: 'BANK_TRANSFER', reference, amount, currency, recordedByUserId: actorUserId },
    });
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: 'PAID', periodStart, periodEnd } });
    await tx.subscription.update({ where: { tenantId }, data: { planId, isTrial: false, endsAt: periodEnd } });
  }

  private async change(
    tenant: TenantContext,
    planId: string,
    work: (tx: Tx, plan: Plan, current: Loaded) => Promise<void>,
  ): Promise<SubscriptionDto> {
    const { tenantId } = tenant;
    await this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      const plan = await tx.plan.findFirst({ where: { id: planId, isActive: true } });
      if (!plan) throw new ApiException(HttpStatus.NOT_FOUND, 'PLAN_NOT_FOUND', 'This plan is not available.');
      await work(tx, plan, await loadSubscription(tx, tenantId));
    });
    return this.get(tenant);
  }

  async get({ tenantId }: TenantContext): Promise<SubscriptionDto> {
    const db = this.prisma;
    const { subscription, settings, state, plan } = await loadSubscription(db, tenantId);
    const [usage, plans, open] = await Promise.all([
      usageOf(db, tenantId),
      db.plan.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      db.invoice.findFirst({ where: { tenantId, status: 'OPEN' } }),
    ]);
    const { endsAt, isTrial, trialUsedAt } = subscription;
    return {
      state,
      plan: toPlanDto(plan),
      chosenPlanName: subscription.plan.name,
      endsAt: endsAt?.toISOString() ?? null,
      graceEndsAt: endsAt && !isTrial ? graceEnd(endsAt, settings.graceDays).toISOString() : null,
      trialAvailable: !trialUsedAt && plan.isDefault,
      usage,
      plans: plans.map(toPlanDto),
      openInvoice: open && toInvoiceDto(open),
      paymentInstructions: this.payments.instructions(settings),
    };
  }

  private record(tx: Tx, action: string, tenantId: string, actorUserId: string, plan: Plan): Promise<void> {
    return this.audit.record(tx, { action, tenantId, actorUserId, targetType: 'plan', targetId: plan.id, metadata: { plan: plan.name } });
  }
}
