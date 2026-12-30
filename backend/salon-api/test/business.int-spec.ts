import { getQueueToken } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, toInstant } from '../src/common/time/zoned-time.js';
import { MailSender } from '../src/mail/mail-sender.js';
import { NotificationDelivery } from '../src/notifications/notification-delivery.js';
import type { NotificationJob } from '../src/notifications/notification-outbox.js';
import { NotificationProcessor } from '../src/notifications/notification.processor.js';
import type { AppointmentReportDto, RevenueReportDto, SummaryDto } from '../src/reports/report.dto.js';
import { day, openSalon, type Salon, today } from './booking-setup.js';
import { dataOf, startTestApp, type TestApp } from './harness.js';

interface Details {
  id: string;
  customer: { id: string };
  messages: { event: string; status: string; at: string }[];
}

describe('business management', () => {
  let t: TestApp;
  let salon: Salon;
  let email: string;

  beforeAll(async () => {
    t = await startTestApp(9);
  });
  beforeEach(async () => {
    await t.resetRateLimits();
    salon = await openSalon(t);
    email = `${salon.slug}@customer.test`;
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => t?.close());

  const rows = () => t.prisma.notification.findMany({ where: { tenantId: salon.tenantId }, orderBy: [{ createdAt: 'asc' }, { nextAttemptAt: 'asc' }] });
  const row = async (event: string) => (await rows()).find((r) => r.event === event)!;
  const settled = (event: string, status: string) => vi.waitFor(async () => expect((await row(event)).status).toBe(status), { timeout: 10_000, interval: 100 });
  const delivery = () => t.worker.get(NotificationDelivery);
  const makeDue = async (event: string) => {
    const { id } = await row(event);
    await t.prisma.notification.update({ where: { id }, data: { nextAttemptAt: new Date() } });
    return id;
  };
  /** Keeps messages out of Redis, as if it were down. */
  const loseJobs = () => vi.spyOn(t.app.get<Queue>(getQueueToken('notifications'), { strict: false }), 'add').mockRejectedValue(new Error('Redis is down'));
  const mailer = () => vi.spyOn(t.worker.get(MailSender), 'send');
  const manual = async (change: object = {}) => dataOf<Details>(await salon.manual({ email, ...change }).expect(201));

  describe('notifications', () => {
    it('emails a guest a working private link, and plans one reminder', async () => {
      await salon.book({ email }).expect(201);
      const token = await t.mailedToken(email, 'Your appointment is confirmed');
      const { reference } = await t.prisma.appointment.findFirstOrThrow({ where: { tenantId: salon.tenantId } });
      await t.http().get(`/api/v1/public/appointments/${reference}`).set('X-Booking-Token', token).expect(200);
      await settled('BOOKED', 'SENT');
      const reminder = await row('REMINDER');
      expect(reminder).toMatchObject({ status: 'PENDING', attemptCount: 0 });
      expect(reminder.appointmentStartsAt.getTime() - reminder.nextAttemptAt.getTime()).toBe(24 * 3_600_000);
      expect(await rows()).toHaveLength(2);
      const [attempt] = await t.prisma.notificationAttempt.findMany({ where: { tenantId: salon.tenantId } });
      expect(attempt).toMatchObject({ succeeded: true });
    });

    it('records nothing without an email address, and no reminder when it is not wanted', async () => {
      await salon.book().expect(201);
      expect(await rows()).toHaveLength(0);
      await manual({ sendReminder: false, startsAt: `${day()}T12:00` });
      expect((await rows()).map((r) => r.event)).toEqual(['BOOKED']);
      expect((await salon.settings({ reminderHours: 0 })).status).toBe(200);
      await manual({ startsAt: `${day()}T14:00`, phone: '0771234568' });
      expect((await rows()).map((r) => r.event)).toEqual(['BOOKED', 'BOOKED']);
      expect((await salon.settings({ reminderHours: 169 })).status).toBe(400);
    });

    it('sends a reminder once, even when two workers try together', async () => {
      await manual();
      await settled('BOOKED', 'SENT');
      const send = mailer();
      const id = await makeDue('REMINDER');
      await Promise.all(Array.from({ length: 5 }, () => delivery().deliver(id)));
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]![0]).toMatchObject({ to: email, subject: expect.stringContaining('Reminder') as string });
      expect(await row('REMINDER')).toMatchObject({ status: 'SENT', attemptCount: 1 });
    });

    it('drops the reminder of a moved or cancelled appointment', async () => {
      const { id } = await manual();
      await salon.api.post(`/appointments/${id}/reschedule`).send({ startsAt: `${day()}T14:00`, employeeId: null }).expect(200);
      await settled('RESCHEDULED', 'SENT');
      const reminders = (await rows()).filter((r) => r.event === 'REMINDER');
      expect(reminders).toHaveLength(2);
      const send = mailer();
      const deliver = async (index: number) => {
        const { id } = reminders[index]!;
        await t.prisma.notification.update({ where: { id }, data: { nextAttemptAt: new Date() } });
        await delivery().deliver(id);
        return (await t.prisma.notification.findUniqueOrThrow({ where: { id } })).status;
      };
      expect(await deliver(0)).toBe('SKIPPED');
      expect(send).not.toHaveBeenCalled();
      await salon.api.post(`/appointments/${id}/cancel`).send({}).expect(200);
      await settled('CANCELLED', 'SENT');
      send.mockClear();
      expect(await deliver(1)).toBe('SKIPPED');
      expect(send).not.toHaveBeenCalled();
    });

    it('books while Redis is down, and the worker finds the message later', async () => {
      const lost = loseJobs();
      await salon.book({ email }).expect(201);
      expect(lost).toHaveBeenCalled();
      expect(await row('BOOKED')).toMatchObject({ status: 'PENDING', attemptCount: 0 });
      lost.mockRestore();
      await t.worker.get(NotificationProcessor).process({ name: 'sweep' } as Job<NotificationJob>);
      await settled('BOOKED', 'SENT');
    });

    it('books while the email provider is down, then tries again later and finally gives up', async () => {
      const send = mailer().mockRejectedValue(Object.assign(new Error(`cannot reach ${email}`), { code: 'ECONNECTION' }));
      await salon.book({ email }).expect(201);
      await vi.waitFor(async () => expect(await t.prisma.notificationAttempt.count({ where: { tenantId: salon.tenantId } })).toBe(1), { timeout: 10_000 });
      const failed = await row('BOOKED');
      expect(failed).toMatchObject({ status: 'PENDING', attemptCount: 1 });
      expect(failed.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000);
      const attempt = await t.prisma.notificationAttempt.findFirstOrThrow({ where: { tenantId: salon.tenantId } });
      expect(attempt).toMatchObject({ succeeded: false, errorCode: 'ECONNECTION' });
      expect(JSON.stringify(attempt)).not.toContain(email);

      for (let n = 2; n <= 6; n++) await delivery().deliver(await makeDue('BOOKED'));
      expect(await row('BOOKED')).toMatchObject({ status: 'FAILED', attemptCount: 6 });
      await delivery().deliver(await makeDue('BOOKED'));
      expect(send).toHaveBeenCalledTimes(6);
    });

    it('sends nothing for a suspended business', async () => {
      const lost = loseJobs();
      await manual();
      lost.mockRestore();
      await t.prisma.tenant.update({ where: { id: salon.tenantId }, data: { status: 'SUSPENDED' } });
      const send = mailer();
      await delivery().deliver(await makeDue('BOOKED'));
      expect(send).not.toHaveBeenCalled();
      expect((await row('BOOKED')).status).toBe('SKIPPED');
    });

    it('shows staff what was sent', async () => {
      const { id } = await manual();
      await settled('BOOKED', 'SENT');
      const { messages } = dataOf<Details>(await salon.api.get(`/appointments/${id}`).expect(200));
      expect(messages).toEqual([
        expect.objectContaining({ event: 'BOOKED', status: 'SENT' }),
        { event: 'REMINDER', status: 'PENDING', at: `${day(6)}T10:00` },
      ]);
    });
  });

  describe('customers', () => {
    const list = async (query = '', api = salon.api) =>
      dataOf<{ items: { id: string; fullName: string }[]; total: number }>(await api.get(`/customers?${query}`).expect(200));

    it('finds people by name, email and phone as people type it, and counts their visits', async () => {
      const { id, customer } = await manual();
      await manual({ fullName: 'Ruwan 100%', phone: '0719999999', email: null, startsAt: `${day()}T12:00` });
      for (const q of ['kamala', email.slice(0, 12), '077 123', '+94 77', '1234567']) {
        expect((await list(`q=${encodeURIComponent(q)}`)).items.map((c) => c.id), q).toEqual([customer.id]);
      }
      expect((await list('q=%25')).items.map((c) => c.fullName)).toEqual(['Ruwan 100%']);
      expect((await list()).total).toBe(2);

      expect(dataOf(await salon.api.get(`/customers/${customer.id}`).expect(200))).toMatchObject({ upcoming: 1, completed: 0, note: null });
      await t.prisma.appointment.update({ where: { id }, data: { status: 'COMPLETED' } });
      expect(dataOf(await salon.api.get(`/customers/${customer.id}`).expect(200))).toMatchObject({ upcoming: 0, completed: 1 });
      const history = dataOf<{ items: { id: string }[] }>(await salon.api.get(`/customers/${customer.id}/appointments`).expect(200));
      expect(history.items.map((a) => a.id)).toEqual([id]);
    });

    it('keeps notes for staff, and out of the audit log', async () => {
      const { customer } = await manual();
      const saved = await salon.api.put(`/customers/${customer.id}/note`).send({ note: ' Allergic to ammonia ' }).expect(200);
      expect(dataOf(saved)).toMatchObject({ note: 'Allergic to ammonia' });
      const entry = await t.prisma.auditLog.findFirstOrThrow({ where: { tenantId: salon.tenantId, action: 'customer.note_changed' } });
      expect(JSON.stringify(entry)).not.toContain('ammonia');
    });

    it('is closed to other salons, employees, and managers of other branches', async () => {
      const { customer } = await manual();
      const other = await openSalon(t);
      const second = await salon.addBranch('Kandy');
      const limited = t.as(await t.addMember(salon.tenantId, ['SALON_MANAGER'], undefined, [second]), salon.tenantId);
      const allowed = t.as(await t.addMember(salon.tenantId, ['SALON_MANAGER'], undefined, [salon.branchId]), salon.tenantId);
      for (const api of [other.api, limited]) {
        expect((await list('', api)).total).toBe(0);
        await api.get(`/customers/${customer.id}`).expect(404);
        await api.put(`/customers/${customer.id}/note`).send({ note: 'x' }).expect(404);
        expect(dataOf(await api.get(`/customers/${customer.id}/appointments`).expect(200))).toMatchObject({ total: 0 });
      }
      await allowed.get(`/customers/${customer.id}`).expect(200);
      const employee = t.as(await t.addMember(salon.tenantId, ['EMPLOYEE']), salon.tenantId);
      for (const path of ['/customers', `/customers/${customer.id}`, '/reports/summary', '/audit-logs']) await employee.get(path).expect(403);
      await allowed.get('/audit-logs').expect(403);
    });
  });

  describe('reports', () => {
    const range = (from: string, to: string, more = '') => `from=${from}&to=${to}${more}`;
    const appointments = async (query: string, api = salon.api) => dataOf<AppointmentReportDto>(await api.get(`/reports/appointments?${query}`).expect(200));
    const revenue = async (query: string, api = salon.api) => dataOf<RevenueReportDto>(await api.get(`/reports/revenue?${query}`).expect(200));
    const set = (id: string, data: object) => t.prisma.appointment.update({ where: { id }, data });

    it('counts by status, and keeps completed value apart from booked value', async () => {
      const made: string[] = [];
      for (const [i, phone] of ['0771111111', '0772222222', '0773333333', '0774444444'].entries()) {
        made.push((await manual({ phone, startsAt: `${day()}T${10 + i}:00` })).id);
      }
      await set(made[0]!, { status: 'COMPLETED' });
      await set(made[1]!, { status: 'CANCELLED' });
      await set(made[2]!, { status: 'NO_SHOW' });
      const report = await appointments(range(day(), day()));
      expect(report.periods).toEqual([{ period: day(), upcoming: 1, completed: 1, cancelled: 1, noShow: 1 }]);
      expect(report.services).toEqual([{ name: 'Haircut', booked: 2 }]);
      expect(report.employees).toEqual([{ name: 'Nimali', completed: 1, noShow: 1, completedValue: '2500.00' }]);
      expect(report.retention).toEqual({ customers: 1, returning: 0 });
      const money = await revenue(range(day(), day()));
      expect(money).toMatchObject({ currency: 'LKR', total: { booked: '5000.00', completed: '2500.00' } });
      expect(await appointments(range(day(8), day(8)))).toMatchObject({ periods: [], services: [], employees: [] });
      expect(await revenue(range(day(8), day(8)))).toMatchObject({ periods: [], total: { booked: '0.00', completed: '0.00' } });
    });

    it("groups by the salon's own days, weeks from Monday, and months", async () => {
      const { id } = await manual();
      // 00:30 on 1 February in Colombo is still 31 January in UTC.
      const startsAt = toInstant('2027-02-01T00:30', 'Asia/Colombo')!;
      const end = new Date(startsAt.getTime() + 3_600_000);
      await set(id, { startsAt, endsAt: end, blockedFrom: startsAt, blockedUntil: end });
      const periods = async (groupBy: string) => (await appointments(range('2027-01-01', '2027-02-28', `&groupBy=${groupBy}`))).periods.map((p) => p.period);
      expect(await periods('day')).toEqual(['2027-02-01']);
      expect(await periods('week')).toEqual(['2027-02-01']);
      expect(await periods('month')).toEqual(['2027-02-01']);
      expect((await appointments(range('2027-01-01', '2027-01-31'))).periods).toEqual([]);
    });

    it('recognizes returning customers', async () => {
      const first = await manual();
      const second = await manual({ startsAt: `${day(8)}T10:00` });
      await Promise.all([first, second].map(({ id }) => set(id, { status: 'COMPLETED' })));
      expect((await appointments(range(day(8), day(8)))).retention).toEqual({ customers: 1, returning: 1 });
      expect((await appointments(range(day(), day(8)))).retention).toEqual({ customers: 1, returning: 0 });
    });

    it("never includes another salon's or another branch's records", async () => {
      await manual();
      const other = await openSalon(t);
      const second = await salon.addBranch('Kandy');
      const limited = t.as(await t.addMember(salon.tenantId, ['SALON_MANAGER'], undefined, [second]), salon.tenantId);
      const query = range(day(), day());
      for (const [api, more] of [[other.api, ''], [other.api, `&branchId=${salon.branchId}`], [limited, ''], [limited, `&branchId=${salon.branchId}`], [salon.api, `&branchId=${second}`]] as const) {
        expect((await appointments(query + more, api)).periods).toEqual([]);
        expect((await revenue(query + more, api)).total.booked).toBe('0.00');
      }
      expect((await appointments(`${query}&branchId=${salon.branchId}`)).periods).toHaveLength(1);
      expect(dataOf(await limited.get('/reports/summary').expect(200))).toMatchObject({ nextSevenDays: 0 });
    });

    it('summarizes today and the next seven days', async () => {
      const { id } = await manual();
      await manual({ phone: '0772222222', startsAt: `${day(8)}T10:00` });
      const summary = async () => dataOf<SummaryDto>(await salon.api.get('/reports/summary').expect(200));
      expect(await summary()).toMatchObject({ today: today(), todayTotal: 0, nextSevenDays: 1, waiting: 0 });
      await set(id, { status: 'PENDING' });
      expect((await summary()).waiting).toBe(1);
      const startsAt = toInstant(`${today()}T12:00`, 'Asia/Colombo')!;
      const end = new Date(startsAt.getTime() + 3_600_000);
      await set(id, { status: 'COMPLETED', startsAt, endsAt: end, blockedFrom: startsAt, blockedUntil: end });
      expect(await summary()).toMatchObject({ todayTotal: 1, todayCompleted: 1, todayRemaining: 0, todayBookedValue: '2500.00', nextSevenDays: 0 });
    });

    it('refuses impossible or very long ranges', async () => {
      for (const query of [range(day(), day(-1)), range('2026-02-30', '2026-03-01'), range(day(), addDays(day(), 366)), `from=${day()}`, range(day(), day(), '&groupBy=year')]) {
        await salon.api.get(`/reports/revenue?${query}`).expect(400);
      }
      await revenue(range(day(), addDays(day(), 365)));
    });
  });

  it('shows the owner who changed what, for their own business only', async () => {
    const { id } = await manual();
    await salon.api.post(`/appointments/${id}/cancel`).send({ reason: 'Private reason' }).expect(200);
    const response = await salon.api.get('/audit-logs?pageSize=2').expect(200);
    const { items } = dataOf<{ items: { action: string; actorName: string; targetId: string }[] }>(response);
    expect(items.map((i) => [i.action, i.actorName, i.targetId])).toEqual([
      ['appointment.cancel', 'Test User', id],
      ['appointment.create', 'Test User', id],
    ]);
    expect(response.text).not.toContain('Private reason');
    const other = await openSalon(t);
    expect((await other.api.get('/audit-logs?pageSize=100').expect(200)).text).not.toContain(id);
  });
});
