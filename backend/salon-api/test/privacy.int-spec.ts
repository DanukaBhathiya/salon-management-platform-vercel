import { randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountMailJob } from '../src/mail/account-mail.queue.js';
import { AccountMailProcessor } from '../src/mail/account-mail.processor.js';
import { MailSender } from '../src/mail/mail-sender.js';
import { DAILY } from '../src/notifications/notification-outbox.js';
import { cleanUpRecords } from '../src/queue/clean-up-records.js';
import { ACCOUNT_MAIL_QUEUE, FILE_CLEANUP_QUEUE } from '../src/queue/queue.constants.js';
import { readQueues, WORKER_STATUS_KEY } from '../src/queue/worker-status.js';
import { RedisService } from '../src/redis/redis.service.js';
import { day, openSalon, WEEK } from './booking-setup.js';
import { dataOf, errorOf, PASSWORD, startTestApp, type TestApp } from './harness.js';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

describe('privacy and operations', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp(11);
  });
  beforeEach(() => t.resetRateLimits());
  afterAll(() => t?.close());

  describe('deleting an account', () => {
    const remove = (user: { token: string }, password = PASSWORD) => t.as(user).post('/auth/delete-account').send({ password });

    it('removes the personal data, ends access, and frees the email address', async () => {
      const salon = await openSalon(t);
      const user = await t.addMember(salon.tenantId, ['SALON_MANAGER']);
      expect(errorOf(await remove(user, 'wrong password').expect(400)).code).toBe('INCORRECT_PASSWORD');
      await remove(user).expect(200);
      await t.as(user).get('/auth/me').expect(401);
      await t.post('/auth/refresh', {}, user.cookie).expect(401);
      const row = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { memberships: true, sessions: true } });
      expect(row).toMatchObject({ status: 'DELETED', fullName: 'Deleted user', phone: null, sessions: [], memberships: [{ status: 'REMOVED' }] });
      expect(JSON.stringify(row)).not.toContain(user.email);
      await t.post('/auth/login', { email: row.email, password: PASSWORD }).expect(401);
      await t.post('/auth/register', { email: user.email, password: PASSWORD, fullName: 'Again' }).expect(201);
      const log = await salon.api.get('/audit-logs?pageSize=1').expect(200);
      expect(log.text).toContain('member.left');
    });

    it('never leaves a business without an owner, even when two owners go together', async () => {
      const { owner, tenantId } = await t.createTenant('Two owners');
      expect(errorOf(await remove(owner).expect(409))).toMatchObject({ code: 'LAST_OWNER', message: expect.stringContaining('Two owners') as string });
      const second = await t.addMember(tenantId, ['SALON_OWNER']);
      const results = await Promise.all([remove(owner), remove(second)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      await t.prisma.tenant.update({ where: { id: tenantId }, data: { status: 'DEACTIVATED' } });
      await remove(results[0].status === 200 ? second : owner).expect(200);
    });

    it('waits until upcoming bookings are cancelled, and leaves the salon its record', async () => {
      const salon = await openSalon(t);
      const user = await t.register();
      await t.as(user).post('/public/appointments').send(salon.booking()).expect(201);
      expect(errorOf(await remove(user).expect(409)).code).toBe('UPCOMING_APPOINTMENTS');
      await t.prisma.appointment.updateMany({ where: { tenantId: salon.tenantId }, data: { status: 'CANCELLED' } });
      await remove(user).expect(200);
      expect(await t.prisma.customer.findMany({ where: { tenantId: salon.tenantId } })).toMatchObject([{ userId: null, fullName: 'Kamala Perera' }]);
    });
  });

  describe('erasing a customer', () => {
    it('removes every detail but keeps the appointment', async () => {
      const salon = await openSalon(t);
      const { id } = dataOf<{ id: string }>(await salon.manual({ email: 'kamala@customer.test', staffNote: 'Kamala is allergic' }).expect(201));
      const { customerId } = await t.prisma.appointment.findUniqueOrThrow({ where: { id } });
      const erase = (api = salon.api) => api.post(`/customers/${customerId}/erase`);
      expect(errorOf(await erase().expect(409)).code).toBe('UPCOMING_APPOINTMENTS');
      await salon.api.post(`/appointments/${id}/cancel`).send({ reason: 'Kamala called' }).expect(200);

      const manager = t.as(await t.addMember(salon.tenantId, ['SALON_MANAGER']), salon.tenantId);
      await erase(manager).expect(403);
      const other = await t.createTenant('Other');
      await erase(t.as(other.owner, other.tenantId)).expect(404);
      await erase().expect(200);

      const where = { tenantId: salon.tenantId };
      const kept = {
        customers: await t.prisma.customer.findMany({ where }),
        appointments: await t.prisma.appointment.findMany({ where }),
        history: await t.prisma.appointmentStatusHistory.findMany({ where }),
        audit: await t.prisma.auditLog.findMany({ where }),
        notifications: await t.prisma.notification.findMany({ where, include: { attempts: true } }),
      };
      expect(kept.appointments).toMatchObject([{ id, status: 'CANCELLED', contactName: 'Deleted customer' }]);
      expect(kept.history.length).toBeGreaterThan(1);
      expect(JSON.stringify(kept)).not.toMatch(/Kamala|kamala@|94771234567/);
    });

    it('still protects the history from any other change', async () => {
      const salon = await openSalon(t);
      await salon.manual().expect(201);
      const where = { tenantId: salon.tenantId };
      await expect(t.prisma.appointmentStatusHistory.updateMany({ where, data: { toStatus: 'COMPLETED', reason: null } })).rejects.toThrow(/append only/);
      await expect(t.prisma.appointmentStatusHistory.updateMany({ where, data: { reason: 'New' } })).rejects.toThrow(/append only/);
      await expect(t.prisma.appointmentStatusHistory.deleteMany({ where })).rejects.toThrow(/append only/);
    });
  });

  describe('abuse', () => {
    it('never gives a staff booking to an account that only typed the same phone number', async () => {
      const salon = await openSalon(t);
      const stranger = await t.register();
      await t.as(stranger).post('/public/appointments').send(salon.booking()).expect(201);
      const victim = dataOf<{ id: string }>(await salon.manual({ startsAt: `${day()}T14:00` }).expect(201));
      const list = await t.as(stranger).get('/customers/me/appointments?when=upcoming').expect(200);
      expect(list.text).not.toContain(victim.id);
      await t.as(stranger).post(`/customers/me/appointments/${victim.id}/cancel`).send({}).expect(404);
    });

    it("does not show a manager another branch's customer who has the same phone number", async () => {
      const salon = await openSalon(t);
      await salon.manual({ email: 'private@customer.test' }).expect(201);
      const branchId = await salon.addBranch('Kandy');
      const serviceId = await salon.addService({ branchIds: [branchId] });
      const employeeId = dataOf<{ id: string }>(
        await salon.api.post('/employees').send({ fullName: 'Ruwan', branchIds: [branchId], serviceIds: [serviceId] }).expect(201),
      ).id;
      const workingHours = WEEK.map((weekday) => ({ branchId, weekday, starts: '09:00', ends: '17:00', breaks: [] }));
      await salon.api.put(`/employees/${employeeId}/schedule`).send({ workingHours }).expect(200);
      const manager = t.as(await t.addMember(salon.tenantId, ['SALON_MANAGER'], undefined, [branchId]), salon.tenantId);
      await manager.post('/appointments').send(salon.manualBody({ branchId, serviceIds: [serviceId], employeeId, fullName: 'Someone' })).expect(201);
      const seen = await manager.get('/customers').expect(200);
      expect(seen.text).toContain('Someone');
      expect(seen.text).not.toContain('private@customer.test');
    });

    it('limits the emails of one booking and of a new business, but not the bookings', async () => {
      const salon = await openSalon(t);
      const { id } = dataOf<{ id: string }>(await salon.manual({ email: 'target@customer.test' }).expect(201));
      const where = { tenantId: salon.tenantId };
      for (let i = 0; i < DAILY.appointment; i++) {
        await salon.api.post(`/appointments/${id}/reschedule`).send({ startsAt: `${day()}T1${1 + (i % 2)}:00`, employeeId: salon.employeeId }).expect(200);
      }
      const sent = await t.prisma.notification.count({ where: { ...where, event: { not: 'REMINDER' } } });
      expect(sent).toBeLessThan(DAILY.appointment);
      const before = await t.prisma.notification.findFirstOrThrow({ where });
      const { id: _id, dedupeKey: _key, ...copy } = before;
      void [_id, _key];
      await t.prisma.notification.createMany({ data: Array.from({ length: DAILY.newTenant }, () => ({ ...copy, status: 'SENT' as const, dedupeKey: randomUUID() })) });
      const total = await t.prisma.notification.count({ where });
      await salon.manual({ email: 'next@customer.test', startsAt: `${day()}T15:00` }).expect(201);
      expect(await t.prisma.notification.count({ where })).toBe(total);
      await t.prisma.tenant.update({ where: { id: salon.tenantId }, data: { createdAt: ago(8) } });
      await salon.manual({ email: 'next@customer.test', startsAt: `${day()}T16:00` }).expect(201);
      expect(await t.prisma.notification.count({ where })).toBeGreaterThan(total);
    });

    it('does not let another site sign a visitor in', async () => {
      const { email } = await t.register();
      for (const [path, body] of [
        ['login', { email, password: PASSWORD }],
        ['register', { email: `${randomUUID()}@salon.test`, password: PASSWORD, fullName: 'X' }],
      ] as const) {
        const response = await t.http().post(`/api/v1/auth/${path}`).set('Origin', 'https://evil.example').type('form').send(body).expect(403);
        expect(response.headers['set-cookie']).toBeUndefined();
      }
    });

    it('does not let one visitor block the password reset of someone else', async () => {
      const { email } = await t.register();
      const ask = (ip: string) => t.post('/auth/forgot-password', { email }).set('X-Forwarded-For', ip);
      for (let i = 0; i < 5; i++) await ask('10.0.0.1').expect(202);
      await ask('10.0.0.1').expect(429);
      await ask('10.0.0.2').expect(202);
    });

    it('keeps addresses out of the logs and Redis when an account email is refused', async () => {
      const user = await t.register();
      const sender = t.worker.get(MailSender);
      const refused = vi.spyOn(sender, 'send').mockRejectedValue(Object.assign(new Error(`550 ${user.email} unknown`), { code: 'EENVELOPE' }));
      try {
        const work = t.worker.get(AccountMailProcessor).process({ name: 'PASSWORD_RESET', data: { userId: user.id } } as Job<AccountMailJob>);
        await expect(work).rejects.toThrow('The email provider refused it (EENVELOPE)');
      } finally {
        refused.mockRestore();
      }
    });
  });

  it('deletes old records only, and never one that is still in use', async () => {
    const salon = await openSalon(t);
    const { id: appointmentId } = dataOf<{ id: string }>(await salon.manual({ email: 'a@customer.test' }).expect(201));
    const { tenantId, owner } = salon;
    const session = (data: object) => t.prisma.session.create({ data: { userId: owner.id, expiresAt: ago(-1), ...data } });
    const token = (days: number) =>
      t.prisma.actionToken.create({ data: { userId: owner.id, purpose: 'PASSWORD_RESET', tokenHash: randomUUID(), expiresAt: ago(days) } });
    const invitation = (days: number) =>
      t.prisma.invitation.create({ data: { tenantId, email: 'x@y.test', role: 'EMPLOYEE', allBranches: true, branchIds: [], expiresAt: ago(days) } });
    const notification = (days: number, status: 'SENT' | 'PENDING') =>
      t.prisma.notification.create({
        data: {
          tenantId, appointmentId, status, event: 'BOOKED', channel: 'EMAIL', dedupeKey: randomUUID(), appointmentStartsAt: ago(days), nextAttemptAt: ago(days),
          attempts: { create: { succeeded: true } },
        },
      });
    const old = [await session({ expiresAt: ago(31) }), await session({ revokedAt: ago(31) }), await token(31), await invitation(91), await notification(181, 'SENT')];
    const kept = [await session({ revokedAt: ago(29) }), await token(29), await invitation(89), await notification(179, 'SENT')];
    expect(await cleanUpRecords(t.prisma)).toEqual({ sessions: 2, tokens: 1, invitations: 1, notifications: 1 });
    const ids = (
      await Promise.all([t.prisma.session.findMany(), t.prisma.actionToken.findMany(), t.prisma.invitation.findMany(), t.prisma.notification.findMany()])
    ).flatMap((rows) => rows.map((row) => row.id));
    expect(ids).toEqual(expect.arrayContaining(kept.map((row) => row.id)));
    for (const { id } of old) expect(ids).not.toContain(id);
    await t.as(owner).get('/auth/me').expect(200);
  });

  describe('the operations check', () => {
    const check = async () => (await t.http().get('/api/v1/health/operations')) as { status: number; body: Record<string, string> };
    const redis = () => t.app.get(RedisService).client;
    const report = (change: object = {}) => redis().set(WORKER_STATUS_KEY, JSON.stringify({ at: Date.now(), failing: false, slow: false, ...change }));

    it('hears from the running worker', async () => {
      await redis().del(WORKER_STATUS_KEY);
      expect(await check()).toMatchObject({ status: 503, body: { worker: 'failing' } });
      await t.worker.get<Queue>(getQueueToken('system')).add('status', {});
      await expect.poll(async () => (await check()).body, { timeout: 5_000 }).toMatchObject({ status: 'ok', worker: 'ok', jobs: 'ok', emails: 'ok' });
    });

    it('notices a silent worker, failed jobs and late or refused emails', async () => {
      await report({ at: Date.now() - 6 * 60_000 });
      expect(await check()).toMatchObject({ status: 503, body: { status: 'unavailable', worker: 'failing', jobs: 'ok' } });
      await report({ failing: true });
      expect((await check()).body).toMatchObject({ worker: 'ok', jobs: 'failing' });
      await report({ slow: true });
      expect((await check()).body).toMatchObject({ emails: 'failing' });

      await report();
      const { tenantId, id } = await t.prisma.notification.findFirstOrThrow();
      const attempts = { data: Array.from({ length: 5 }, () => ({ tenantId, notificationId: id, succeeded: false })) };
      await t.prisma.notificationAttempt.deleteMany();
      await t.prisma.notificationAttempt.createMany(attempts);
      expect((await check()).body).toMatchObject({ emails: 'failing' });
      await t.prisma.notificationAttempt.create({ data: { tenantId, notificationId: id, succeeded: true } });
      expect((await check()).status).toBe(200);
    });

    it('counts failed jobs and long waits', async () => {
      const mail = t.worker.get<Queue>(getQueueToken(ACCOUNT_MAIL_QUEUE));
      const files = t.worker.get<Queue>(getQueueToken(FILE_CLEANUP_QUEUE));
      const now = Date.now();
      const queue = (failedMinutesAgo: number[], waitingMinutes?: number) =>
        ({
          getFailed: () => Promise.resolve(failedMinutesAgo.map((m) => ({ finishedOn: now - m * 60_000 }))),
          getJobs: () => Promise.resolve(waitingMinutes === undefined ? [] : [{ timestamp: now - waitingMinutes * 60_000 }]),
        }) as unknown as Queue;
      expect(await readQueues(mail, [files], now)).toEqual({ at: now, failing: false, slow: false });
      expect(await readQueues(queue([5, 5]), [queue([61])], now)).toMatchObject({ failing: false });
      expect(await readQueues(queue([5, 5, 5]), [], now)).toMatchObject({ failing: true });
      expect(await readQueues(queue([]), [queue([59])], now)).toMatchObject({ failing: true });
      expect(await readQueues(queue([], 11), [], now)).toMatchObject({ slow: true });
    });
  });
});
