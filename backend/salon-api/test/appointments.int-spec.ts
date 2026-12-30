import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppointmentDetailsDto, AppointmentPageDto, AvailabilityDto, CustomerBookingDto, CustomerBookingPageDto, NewBookingDto } from '../src/appointments/appointment.dto.js';
import { day, openSalon, type Salon, today } from './booking-setup.js';
import { dataOf, errorOf, startTestApp, type TestApp } from './harness.js';

describe('appointments', () => {
  let t: TestApp;
  let salon: Salon;
  const pub = (path: string) => t.http().get(`/api/v1/public${path}`);
  const slots = async (query: Record<string, string> = {}, s = salon) => {
    const search = new URLSearchParams({ branchId: s.branchId, serviceIds: s.serviceId, date: day(), ...query });
    const response = await pub(`/salons/${s.slug}/availability?${search}`).expect(200);
    return dataOf<AvailabilityDto>(response).slots.map((slot) => slot.slice(11));
  };
  const codeOf = (response: Parameters<typeof errorOf>[0]) => errorOf(response).code;
  const fieldsOf = (response: Parameters<typeof errorOf>[0]) => errorOf(response).errors.map((e) => e.field);
  const booked = async (change: object = {}) => dataOf<NewBookingDto>(await salon.book(change).expect(201));
  const statuses = (responses: { status: number }[]) => responses.map((r) => r.status).sort();

  beforeAll(async () => {
    t = await startTestApp(8);
  });
  beforeEach(async () => {
    await t.resetRateLimits();
    salon = await openSalon(t);
  });
  afterAll(() => t?.close());

  describe('customers', () => {
    const mine = async (user: Parameters<TestApp['as']>[0], when = 'upcoming') =>
      dataOf<CustomerBookingPageDto>(await t.as(user).get(`/customers/me/appointments?when=${when}`).expect(200));
    const bookAs = async (user: Parameters<TestApp['as']>[0], change: object = {}) =>
      dataOf<NewBookingDto>(await t.as(user).post('/public/appointments').send(salon.booking(change)).expect(201));

    it('see and change only their own bookings', async () => {
      const [kamala, other] = [await t.register(), await t.register()];
      const { id } = await bookAs(kamala);
      await booked({ startsAt: `${day()}T12:00` });
      expect((await mine(kamala)).items.map((i) => i.id)).toEqual([id]);
      expect((await mine(other)).total).toBe(0);
      const path = `/customers/me/appointments/${id}`;
      await t.as(other).get(path).expect(404);
      await t.as(other).post(`${path}/cancel`).send({}).expect(404);
      await t.as(other).post(`${path}/reschedule`).send({ startsAt: `${day()}T14:00` }).expect(404);
      await t.as(other).get(`${path}/availability?date=${day()}`).expect(404);

      const free = dataOf<AvailabilityDto>(await t.as(kamala).get(`${path}/availability?date=${day()}`).expect(200)).slots;
      expect(free).toContain(`${day()}T10:15`);
      expect(free).not.toContain(`${day()}T11:30`);
      const moved = await t.as(kamala).post(`${path}/reschedule`).send({ startsAt: `${day()}T10:15` }).expect(200);
      expect(dataOf<CustomerBookingDto>(moved).startsAt).toBe(`${day()}T10:15`);
      await t.as(kamala).post(`${path}/reschedule`).send({ startsAt: `${day()}T12:00` }).expect(409);

      const cancelled = await t.as(kamala).post(`${path}/cancel`).send({ reason: 'Unwell' }).expect(200);
      expect(dataOf(cancelled)).toMatchObject({ status: 'CANCELLED', canChange: false });
      expect(codeOf(await t.as(kamala).post(`${path}/cancel`).send({}).expect(409))).toBe('BOOKING_LOCKED');
      expect(await slots()).toContain('10:15');
      expect((await mine(kamala)).total).toBe(0);
      expect((await mine(kamala, 'past')).total).toBe(1);
    });

    it('can use the secret link as guests, and need the salon after the notice period', async () => {
      const { reference, token } = await booked();
      const guest = (action: string, body: object, secret = token) =>
        t.http().post(`/api/v1/public/appointments/${reference}/${action}`).set('X-Booking-Token', secret).send(body);
      await guest('cancel', {}, 'wrong').expect(404);
      await guest('reschedule', { startsAt: `${day()}T15:00` }).expect(200);
      await salon.settings({ changeNoticeMinutes: 43_200 });
      expect(codeOf(await guest('cancel', {}).expect(409))).toBe('BOOKING_LOCKED');
      await salon.settings({ changeNoticeMinutes: 0, autoConfirm: false });
      expect(dataOf(await guest('reschedule', { startsAt: `${day()}T09:00` }).expect(200))).toMatchObject({ status: 'PENDING' });
      await guest('cancel', {}).expect(200);
    });

    it("a guest who types someone's phone number never touches that person's record", async () => {
      const kamala = await t.register();
      await bookAs(kamala);
      await booked({ fullName: 'Impostor', startsAt: `${day()}T12:00` });
      expect((await mine(kamala)).total).toBe(1);
      const customers = await t.prisma.customer.findMany({ where: { tenantId: salon.tenantId }, orderBy: { createdAt: 'asc' } });
      expect(customers.map((c) => [c.fullName, c.userId])).toEqual([['Kamala Perera', kamala.id], ['Impostor', null]]);
    });

    it('are refused, not treated as guests, when the sign-in is invalid', async () => {
      await t.as({ token: 'expired' }).post('/public/appointments').send(salon.booking()).expect(401);
    });

    it('save their contact details in one format', async () => {
      const user = await t.register();
      const response = await t.as(user).put('/customers/me').send({ fullName: 'Kamala', phone: '077 123 4567' }).expect(200);
      expect(dataOf(response)).toEqual({ fullName: 'Kamala', phone: '+94771234567' });
      await t.as(user).put('/customers/me').send({ fullName: 'Kamala', phone: '12' }).expect(400);
    });
  });

  describe('staff', () => {
    const list = async (api: Salon['api'], query = '') =>
      dataOf<AppointmentPageDto>(await api.get(`/appointments?from=${day()}&to=${day()}${query}`).expect(200));

    it('take an appointment through the day, with a full history', async () => {
      salon = await openSalon(t, { from: '00:00', to: '24:00' });
      const created = await salon.manual({ startsAt: `${today()}T00:00`, phone: null, staffNote: 'Allergic to ammonia' }).expect(201);
      const { id, actions } = dataOf<AppointmentDetailsDto>(created);
      expect(actions).toEqual(['check-in', 'start', 'no-show', 'cancel', 'reschedule']);
      const act = (action: string) => salon.api.post(`/appointments/${id}/${action}`).send(action === 'cancel' ? {} : undefined);
      expect(codeOf(await act('complete').expect(409))).toBe('APPOINTMENT_ACTION_NOT_ALLOWED');
      await act('check-in').expect(200);
      await act('no-show').expect(409);
      await act('start').expect(200);
      await act('cancel').expect(409);
      const done = dataOf<AppointmentDetailsDto>(await act('complete').expect(200));
      expect(done).toMatchObject({ status: 'COMPLETED', actions: [], staffNote: 'Allergic to ammonia' });
      expect(done.history.map((h) => [h.fromStatus, h.toStatus, h.actor])).toEqual([
        [null, 'CONFIRMED', 'STAFF'],
        ['CONFIRMED', 'CHECKED_IN', 'STAFF'],
        ['CHECKED_IN', 'IN_PROGRESS', 'STAFF'],
        ['IN_PROGRESS', 'COMPLETED', 'STAFF'],
      ]);
      const entry = await t.prisma.appointmentStatusHistory.findFirstOrThrow({ where: { appointmentId: id } });
      await expect(t.prisma.appointmentStatusHistory.delete({ where: { id: entry.id } })).rejects.toThrow(/append only/);
    });

    it('record a change once when two people make it together', async () => {
      const { id } = await booked();
      const responses = await Promise.all([1, 2].map(() => salon.api.post(`/appointments/${id}/cancel`).send({ reason: 'Closed' })));
      expect(statuses(responses)).toEqual([200, 409]);
    });

    it('record moves, and free the earlier time', async () => {
      const ruwan = await salon.hire('Ruwan');
      const { id } = await booked();
      const body = { startsAt: `${day()}T14:00`, employeeId: ruwan };
      const moved = dataOf<AppointmentDetailsDto>(await salon.api.post(`/appointments/${id}/reschedule`).send(body).expect(200));
      expect(moved).toMatchObject({ startsAt: `${day()}T14:00`, employee: { name: 'Ruwan' }, status: 'CONFIRMED' });
      expect(moved.history.at(-1)).toMatchObject({ previousStartsAt: `${day()}T10:00`, actor: 'STAFF' });
      await booked();
    });

    it('never show staff notes to the customer', async () => {
      const { id, reference, token } = await booked();
      await salon.api.put(`/appointments/${id}/staff-note`).send({ staffNote: 'Difficult' }).expect(200);
      const seen = await pub(`/appointments/${reference}`).set('X-Booking-Token', token).expect(200);
      expect(seen.text).not.toContain('Difficult');
    });

    it('see only their own appointments as employees, without contact details', async () => {
      const ruwan = await salon.hire('Ruwan');
      const own = await booked({ employeeId: ruwan });
      const other = await booked();
      const login = await t.addMember(salon.tenantId, ['EMPLOYEE']);
      await t.prisma.employee.update({ where: { id: ruwan }, data: { membershipId: login.membershipId } });
      const api = t.as(login, salon.tenantId);
      const found = await list(api);
      expect(found.items.map((i) => i.id)).toEqual([own.id]);
      expect(found.items[0]!.customer).toMatchObject({ name: 'Kamala Perera', phone: null, email: null });
      expect(found.items[0]!.actions).toEqual([]);
      await api.get(`/appointments/${other.id}`).expect(404);
      await api.post(`/appointments/${other.id}/check-in`).expect(404);
      await api.post(`/appointments/${own.id}/cancel`).send({}).expect(403);
      await api.post('/appointments').send({}).expect(403);
    });

    it('see only the branches they manage', async () => {
      const { id } = await booked();
      const kandy = await salon.addBranch('Kandy');
      const manager = t.as(await t.addMember(salon.tenantId, ['SALON_MANAGER'], undefined, [kandy]), salon.tenantId);
      expect((await list(manager)).total).toBe(0);
      await manager.get(`/appointments/${id}`).expect(404);
      await manager.post(`/appointments/${id}/cancel`).send({}).expect(404);
      const body = salon.manualBody({ startsAt: `${day()}T15:00` });
      expect(fieldsOf(await manager.post('/appointments').send(body).expect(400))).toEqual(['branchId']);
      const query = new URLSearchParams({ branchId: salon.branchId, serviceIds: salon.serviceId, date: day() });
      await manager.get(`/appointments/availability?${query}`).expect(400);
    });

    it("cannot reach another salon's appointments", async () => {
      const { id } = await booked();
      const rival = await openSalon(t);
      expect((await list(rival.api)).total).toBe(0);
      const path = `/appointments/${id}`;
      await rival.api.get(path).expect(404);
      await rival.api.get(`${path}/availability?date=${day()}`).expect(404);
      await rival.api.put(`${path}/staff-note`).send({ staffNote: 'x' }).expect(404);
      await rival.api.post(`${path}/reschedule`).send({ startsAt: `${day()}T14:00` }).expect(404);
      for (const action of ['confirm', 'check-in', 'start', 'complete', 'no-show', 'cancel']) {
        await rival.api.post(`${path}/${action}`).send({}).expect(404);
      }
      expect((await list(salon.api, '&status=CONFIRMED')).items.map((i) => i.id)).toEqual([id]);
    });

    it('cannot remove what upcoming appointments depend on', async () => {
      const { id } = await booked();
      expect(codeOf(await salon.api.delete(`/employees/${salon.employeeId}`).expect(409))).toBe('HAS_UPCOMING_APPOINTMENTS');
      expect(codeOf(await salon.api.delete(`/branches/${salon.branchId}`).expect(409))).toBe('HAS_UPCOMING_APPOINTMENTS');
      expect(codeOf(await salon.api.patch('/tenant').send({ timezone: 'Europe/London' }).expect(409))).toBe('HAS_UPCOMING_APPOINTMENTS');
      await salon.api.post(`/appointments/${id}/cancel`).send({}).expect(200);
      await salon.api.delete(`/employees/${salon.employeeId}`).expect(200);
    });

    it('get a clear answer for a bad date range', async () => {
      const get = (from: string, to: string) => salon.api.get(`/appointments?from=${from}&to=${to}`);
      expect(fieldsOf(await get('2026-02-30', '2026-03-01').expect(400))).toEqual(['from']);
      expect(fieldsOf(await get('2026-03-02', '2026-03-01').expect(400))).toEqual(['to']);
      expect(fieldsOf(await get('2026-01-01', '2026-06-01').expect(400))).toEqual(['to']);
    });
  });
});
