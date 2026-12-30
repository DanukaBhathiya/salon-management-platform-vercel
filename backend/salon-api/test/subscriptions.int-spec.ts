import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setSuperAdmin } from '../src/admin/super-admin.js';
import type { AdminInvoiceDto, AdminPlanDto, AdminTenantDetailsDto, DashboardDto } from '../src/admin/admin.dto.js';
import { toLocalTime } from '../src/common/time/zoned-time.js';
import type { SubscriptionDto } from '../src/subscriptions/subscription.dto.js';
import { day, openSalon } from './booking-setup.js';
import { dataOf, errorOf, startTestApp, type TestApp, type TestUser } from './harness.js';

const DAY = 86_400_000;
const HOURS = [{ weekday: 1, opens: '09:00', closes: '17:00' }];

describe('plans and administration', () => {
  let t: TestApp;
  let adminUser: TestUser;
  let admin: ReturnType<TestApp['as']>;
  let owner: TestUser;
  let tenantId: string;
  let api: ReturnType<TestApp['as']>;

  const plans = async () => dataOf<AdminPlanDto[]>(await admin.get('/admin/plans').expect(200));
  const planNamed = async (name: string) => (await plans()).find((p) => p.name === name)!;
  /** What the plan form sends. */
  const toInput = (plan: AdminPlanDto) =>
    Object.fromEntries(Object.entries(plan).filter(([key]) => !['id', 'isDefault', 'businesses'].includes(key)));
  const savePlan = async (name: string, change: object) => {
    const plan = await planNamed(name);
    return admin.put(`/admin/plans/${plan.id}`).send({ ...toInput(plan), ...change });
  };
  const view = async () => dataOf<SubscriptionDto>(await api.get('/subscription').expect(200));
  const assign = (data: object) => t.prisma.subscription.update({ where: { tenantId }, data });
  const choose = async (name: string) => api.post('/subscription/upgrade').send({ planId: (await planNamed(name)).id });
  const order = async (name: string) => {
    const response = await choose(name);
    expect(response.status).toBe(200);
    return dataOf<SubscriptionDto>(response).openInvoice!;
  };
  const pay = (id: string, reference = 'BANK-1') => admin.post(`/admin/invoices/${id}/pay`).send({ reference });
  const addBranch = (status = 'ACTIVE') => api.post('/branches').send({ name: 'B', address: '1 Main Street', city: 'Galle', openingHours: HOURS, status });

  beforeAll(async () => {
    t = await startTestApp(10);
    adminUser = await t.register({ verified: true });
    await setSuperAdmin(process.env.DATABASE_URL!, adminUser.email.toUpperCase(), true);
    admin = t.as(adminUser);
  });
  beforeEach(async () => {
    await t.resetRateLimits();
    await savePlan('Pro', { isActive: true });
    await admin.put('/admin/settings').send({ graceDays: 7, paymentInstructions: 'Pay to account X' }).expect(200);
    ({ owner, tenantId } = await t.createTenant(`Salon ${randomUUID().slice(0, 8)}`));
    api = t.as(owner, tenantId);
    // As a new business really starts.
    await assign({ planId: (await planNamed('Free')).id });
  });
  afterAll(() => t?.close());

  describe('limits', () => {
    it('stops additions at the limit, but not edits or inactive records', async () => {
      const first = dataOf<{ id: string }>(await addBranch().expect(201)).id;
      const refused = await addBranch().expect(403);
      expect(errorOf(refused)).toMatchObject({ code: 'PLAN_LIMIT_REACHED', message: expect.stringContaining('1 active branch.') as string });
      const second = dataOf<{ id: string }>(await addBranch('INACTIVE').expect(201)).id;
      const edit = (id: string, status: string) => api.put(`/branches/${id}`).send({ name: 'C', address: '2 Main Street', city: 'Galle', openingHours: [], status });
      await edit(first, 'ACTIVE').expect(200);
      await edit(second, 'ACTIVE').expect(403);
      await edit(first, 'INACTIVE').expect(200);
      await edit(second, 'ACTIVE').expect(200);
      expect((await view()).usage).toEqual({ branches: 1, employees: 0, services: 0 });
    });

    it('holds when many requests arrive together', async () => {
      await savePlan('Free', { employeeLimit: 3, serviceLimit: 2 });
      const hire = () => api.post('/employees').send({ fullName: 'Nimali', branchIds: [], serviceIds: [] });
      const offer = () => api.post('/services').send({ name: 'Cut', durationMinutes: 30, price: '100', branchIds: [] });
      const statuses = await Promise.all([...Array.from({ length: 6 }, hire), ...Array.from({ length: 6 }, offer)]);
      expect(statuses.slice(0, 6).filter((r) => r.status === 201)).toHaveLength(3);
      expect(statuses.slice(6).filter((r) => r.status === 201)).toHaveLength(2);
      await savePlan('Free', { serviceLimit: 20 });
    });

    it('leaves out reports and reminders that the plan does not include', async () => {
      const query = `from=${day()}&to=${day()}`;
      expect(errorOf(await api.get(`/reports/revenue?${query}`).expect(403)).code).toBe('FEATURE_NOT_IN_PLAN');
      await api.get(`/reports/appointments?${query}`).expect(403);
      await api.get('/reports/summary').expect(200);

      const salon = await openSalon(t);
      const { id: planId } = await planNamed('Free');
      await t.prisma.subscription.update({ where: { tenantId: salon.tenantId }, data: { planId } });
      await salon.manual({ email: 'a@customer.test' }).expect(201);
      const events = await t.prisma.notification.findMany({ where: { tenantId: salon.tenantId }, select: { event: true } });
      expect(events).toEqual([{ event: 'BOOKED' }]);
    });

    it('keeps every record after a plan ends, and only then applies the free limits', async () => {
      const { id: planId } = await planNamed('Pro');
      await assign({ planId, endsAt: new Date(Date.now() + DAY) });
      await addBranch().expect(201);
      await addBranch().expect(201);
      await assign({ endsAt: new Date(Date.now() - DAY) });
      expect(await view()).toMatchObject({ state: 'GRACE', plan: { name: 'Pro' } });
      await addBranch().expect(201);
      await assign({ endsAt: new Date(Date.now() - 8 * DAY) });
      expect(await view()).toMatchObject({ state: 'ENDED', plan: { name: 'Free' }, chosenPlanName: 'Pro', usage: { branches: 3 } });
      await addBranch().expect(403);
      const { items } = dataOf<{ items: { status: string }[] }>(await api.get('/branches').expect(200));
      expect(items.map((b) => b.status)).toEqual(['ACTIVE', 'ACTIVE', 'ACTIVE']);
    });
  });

  describe('choosing a plan', () => {
    it('starts a business on the free plan, with one trial', async () => {
      const user = await t.register({ verified: true });
      const created = dataOf<{ id: string }>(await t.as(user).post('/tenants').send({ name: 'New' }).expect(201));
      const mine = t.as(user, created.id);
      const before = dataOf<SubscriptionDto>(await mine.get('/subscription').expect(200));
      expect(before).toMatchObject({ state: 'ACTIVE', plan: { name: 'Free' }, trialAvailable: true, endsAt: null });
      expect(before.plans.map((p) => p.name)).toEqual(['Free', 'Pro']);

      const { id: planId, trialDays } = await planNamed('Pro');
      const trial = dataOf<SubscriptionDto>(await mine.post('/subscription/trial').send({ planId }).expect(200));
      expect(trial).toMatchObject({ state: 'TRIAL', plan: { name: 'Pro' }, trialAvailable: false });
      expect(Math.round((Date.parse(trial.endsAt!) - Date.now()) / DAY)).toBe(trialDays);
      await mine.post('/subscription/trial').send({ planId }).expect(409);
      // Going back to free does not give a second trial.
      await mine.post('/subscription/upgrade').send({ planId: before.plan.id }).expect(200);
      expect(errorOf(await mine.post('/subscription/trial').send({ planId }).expect(409)).code).toBe('TRIAL_NOT_AVAILABLE');
    });

    it('starts a paid plan only when a Super Admin records the payment, and only once', async () => {
      const invoice = await order('Pro');
      expect(invoice).toMatchObject({ status: 'OPEN', amount: '2500.00', planName: 'Pro' });
      expect(await view()).toMatchObject({ plan: { name: 'Free' }, paymentInstructions: 'Pay to account X' });

      const results = await Promise.all(Array.from({ length: 4 }, () => pay(invoice.id)));
      expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
      const paid = await view();
      expect(paid).toMatchObject({ state: 'ACTIVE', plan: { name: 'Pro' }, openInvoice: null });
      expect(Date.parse(paid.endsAt!) - Date.now()).toBeGreaterThan(27 * DAY);
      expect(await t.prisma.payment.count({ where: { tenantId } })).toBe(1);

      // A renewal continues where the paid time ends.
      const renewal = await order('Pro');
      const { periodStart } = dataOf<AdminInvoiceDto>(await pay(renewal.id).expect(200));
      expect(periodStart).toBe(paid.endsAt);
      expect(errorOf(await choose('Free')).code).toBe('PLAN_STILL_PAID');
    });

    it('keeps the ordered price, and one open invoice for the plan chosen last', async () => {
      const first = await order('Pro');
      await savePlan('Pro', { price: '3000' });
      expect((await view()).openInvoice).toMatchObject({ id: first.id, amount: '2500.00' });
      const second = await order('Pro');
      expect(second.amount).toBe('3000.00');
      await pay(first.id).expect(409);
      const list = dataOf<{ items: { status: string }[] }>(await api.get('/subscription/invoices').expect(200));
      expect(list.items.map((i) => i.status)).toEqual(['OPEN', 'VOID']);
      await admin.post(`/admin/invoices/${second.id}/void`).send({ reason: 'Ordered by mistake' }).expect(200);
      expect((await view()).openInvoice).toBeNull();
      await savePlan('Pro', { price: '2500' });
    });

    it('takes no orders without payment instructions or for a plan that is not offered', async () => {
      expect((await choose('Business')).status).toBe(404);
      await admin.put('/admin/settings').send({ graceDays: 7, paymentInstructions: ' ' }).expect(200);
      expect(errorOf(await choose('Pro')).code).toBe('PAYMENT_NOT_AVAILABLE');
    });

    it("is for the owner only, and never shows another salon's invoices", async () => {
      const { id } = await order('Pro');
      const manager = t.as(await t.addMember(tenantId, ['SALON_MANAGER']), tenantId);
      for (const path of ['/subscription', '/subscription/invoices']) await manager.get(path).expect(403);
      await manager.post('/subscription/upgrade').send({ planId: randomUUID() }).expect(403);
      const other = await t.createTenant('Other');
      const response = await t.as(other.owner, other.tenantId).get('/subscription/invoices').expect(200);
      expect(response.text).not.toContain(id);
      await api.post(`/admin/invoices/${id}/pay`).send({ reference: 'x' }).expect(403);
    });
  });

  describe('Super Admin', () => {
    it('is the only one who can use the console, until the role is taken away', async () => {
      const document = (await t.http().get('/api/docs-json')).body as { paths: Record<string, Record<string, unknown>> };
      const routes = Object.entries(document.paths).flatMap(([path, operations]) =>
        path.startsWith('/api/v1/admin') ? Object.keys(operations).map((method) => [method as 'get', path.slice(7).replace(/\{\w+\}/, randomUUID())] as const) : [],
      );
      expect(routes.length).toBeGreaterThanOrEqual(16);
      for (const [method, path] of routes) expect((await api[method](path)).status, `${method} ${path}`).toBe(403);

      const temporary = await t.register();
      await expect(setSuperAdmin(process.env.DATABASE_URL!, temporary.email, true)).rejects.toThrow(/Confirm/);
      await t.prisma.user.update({ where: { id: temporary.id }, data: { emailVerifiedAt: new Date() } });
      await setSuperAdmin(process.env.DATABASE_URL!, temporary.email, true);
      await t.as(temporary).get('/admin/dashboard').expect(200);
      await setSuperAdmin(process.env.DATABASE_URL!, temporary.email, false);
      await t.as(temporary).get('/admin/dashboard').expect(403);
    });

    it('suspends and restores a business with a reason, which is audited', async () => {
      const salon = await openSalon(t);
      const act = (action: string, body: object = { reason: 'Unpaid for months' }) => admin.post(`/admin/tenants/${salon.tenantId}/${action}`).send(body);
      await act('suspend', { reason: ' ' }).expect(400);
      expect(dataOf(await act('suspend').expect(200))).toMatchObject({ status: 'SUSPENDED' });
      await act('suspend').expect(409);
      expect(errorOf(await salon.api.get('/tenant').expect(403)).code).toBe('TENANT_SUSPENDED');
      await t.http().get(`/api/v1/public/salons/${salon.slug}`).expect(404);
      expect((await salon.book()).status).toBe(404);
      await act('deactivate').expect(200);
      await act('activate').expect(200);
      await salon.api.get('/tenant').expect(200);

      const logs = dataOf<{ items: { action: string; metadata: unknown }[] }>(await admin.get(`/admin/audit-logs?tenantId=${salon.tenantId}&pageSize=3`).expect(200));
      expect(logs.items.map((l) => l.action)).toEqual(['platform.tenant_activated', 'platform.tenant_deactivated', 'platform.tenant_suspended']);
      expect(logs.items[2]!.metadata).toEqual({ from: 'ACTIVE', reason: 'Unpaid for months' });
      const own = await salon.api.get('/audit-logs?pageSize=1').expect(200);
      expect(own.text).toContain('Platform support');
      expect(own.text).not.toContain('Unpaid');
    });

    it("finds businesses and shows totals, but never a salon's customers", async () => {
      const salon = await openSalon(t);
      await salon.book({ email: 'secret@customer.test' }).expect(201);
      const { name } = dataOf<{ name: string }>(await salon.api.get('/tenant'));
      for (const q of [name.toLowerCase(), salon.owner.email]) {
        const found = dataOf<{ items: { id: string }[] }>(await admin.get(`/admin/tenants?q=${encodeURIComponent(q)}`).expect(200));
        expect(found.items.map((i) => i.id)).toEqual([salon.tenantId]);
      }
      const response = await admin.get(`/admin/tenants/${salon.tenantId}`).expect(200);
      expect(dataOf<AdminTenantDetailsDto>(response)).toMatchObject({
        owners: [{ email: salon.owner.email }],
        usage: { branches: 1, employees: 1, services: 1 },
        recentAppointments: 1,
      });
      const logs = await admin.get(`/admin/audit-logs?tenantId=${salon.tenantId}&pageSize=100`).expect(200);
      for (const { text } of [response, logs]) expect(text).not.toMatch(/Kamala|secret@customer|94771234567/);
      await admin.get(`/admin/tenants/${randomUUID()}`).expect(404);
      await t.as(adminUser, salon.tenantId).get('/customers').expect(403);
    });

    it('sets a plan by hand, through its last day in the time zone of the business', async () => {
      const { id: planId } = await planNamed('Business');
      const set = (body: object) => admin.put(`/admin/tenants/${tenantId}/subscription`).send({ planId, lastDay: day(30), reason: 'Partner', ...body });
      const { endsAt } = dataOf<AdminTenantDetailsDto>(await set({}).expect(200));
      expect(toLocalTime(new Date(endsAt!), 'Asia/Colombo')).toBe(`${day(31)}T00:00`);
      expect(await view()).toMatchObject({ state: 'ACTIVE', plan: { name: 'Business' } });
      const ending = dataOf<{ items: { id: string }[] }>(await admin.get('/admin/subscriptions?pageSize=100').expect(200));
      expect(ending.items.map((i) => i.id)).toContain(tenantId);
      await set({ lastDay: null }).expect(200);
      expect((await view()).endsAt).toBeNull();
      await set({ planId: randomUUID() }).expect(400);
      await set({ lastDay: '2026-02-30' }).expect(400);
    });

    it('protects the default plan and refuses bad ones', async () => {
      for (const change of [{ price: '10' }, { isActive: false }, { trialDays: 7 }]) expect((await savePlan('Free', change)).status).toBe(400);
      for (const change of [{ price: '0' }, { branchLimit: 0 }, { features: ['MAGIC'] }, { currency: 'ABC' }]) expect((await savePlan('Pro', change)).status).toBe(400);
      expect(errorOf(await savePlan('Pro', { name: 'Free' })).errors).toEqual([expect.objectContaining({ field: 'name' })]);
      const plan = toInput(await planNamed('Pro'));
      const added = dataOf<AdminPlanDto>(await admin.post('/admin/plans').send({ ...plan, name: `Extra ${randomUUID().slice(0, 6)}`, isActive: false }).expect(201));
      expect(added).toMatchObject({ isDefault: false, businesses: 0 });
    });

    it('shows platform figures and payments', async () => {
      const { id } = await order('Pro');
      const before = dataOf<DashboardDto>(await admin.get('/admin/dashboard').expect(200));
      await pay(id, 'REF-77').expect(200);
      const after = dataOf<DashboardDto>(await admin.get('/admin/dashboard').expect(200));
      expect(after.openInvoices).toBe(before.openInvoices - 1);
      const received = (d: DashboardDto) => Number(d.received.find((r) => r.currency === 'LKR')?.amount ?? 0);
      expect(received(after) - received(before)).toBe(2500);
      const { items } = dataOf<{ items: AdminInvoiceDto[] }>(await admin.get('/admin/payments?status=PAID').expect(200));
      expect(items[0]).toMatchObject({ id, tenantId, reference: 'REF-77' });
    });
  });
});
