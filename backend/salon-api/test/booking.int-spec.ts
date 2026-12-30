import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppointmentDetailsDto, AvailabilityDto, CustomerBookingDto, NewBookingDto } from '../src/appointments/appointment.dto.js';
import type { PublicSalonDto, SalonCardPageDto } from '../src/salon/salon.dto.js';
import { day, openSalon, type Salon } from './booking-setup.js';
import { dataOf, errorOf, startTestApp, type TestApp } from './harness.js';

describe('booking', () => {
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
    t = await startTestApp(7);
  });
  beforeEach(async () => {
    await t.resetRateLimits();
    salon = await openSalon(t);
  });
  afterAll(() => t?.close());

  describe('discovery', () => {
    it('finds published salons by name, service, city and category', async () => {
      const find = async (query: Record<string, string>) =>
        dataOf<SalonCardPageDto>(await pub(`/salons?pageSize=100&${new URLSearchParams(query)}`).expect(200)).items.map((i) => i.slug);
      await salon.addService({ name: `Balayage ${salon.slug}` });
      await salon.addService({ name: `Secret ${salon.slug}`, isPublic: false });
      for (const query of [{ q: salon.slug.toUpperCase() }, { q: `balayage ${salon.slug}` }, { city: 'colom' }, { category: 'hair-salon' }] as Record<string, string>[]) {
        expect(await find(query)).toContain(salon.slug);
      }
      for (const query of [{ q: `secret ${salon.slug}` }, { q: '%' }, { city: 'Jaffna' }, { category: 'nope' }] as Record<string, string>[]) {
        expect(await find(query)).not.toContain(salon.slug);
      }
      await salon.api.post('/salon/unpublish').expect(200);
      expect(await find({ q: salon.slug })).toEqual([]);
      await pub(`/salons/${salon.slug}`).expect(404);
      await salon.book().expect(404);
    });

    it('shows public details only, and nothing for a suspended salon', async () => {
      await salon.addService({ name: 'Staff only', isPublic: false });
      await salon.hire('Hidden', { isPublic: false, phone: '0777654321' });
      const response = await pub(`/salons/${salon.slug}`).expect(200);
      const found = dataOf<PublicSalonDto>(response);
      expect(found.services.map((s) => s.name)).toEqual(['Haircut']);
      expect(found.staff.map((s) => s.name)).toEqual(['Nimali']);
      expect(response.text).not.toMatch(/777654321|tenantId|membership|buffer/i);
      await t.prisma.tenant.update({ where: { id: salon.tenantId }, data: { status: 'SUSPENDED' } });
      await pub(`/salons/${salon.slug}`).expect(404);
      await salon.book().expect(404);
    });
  });

  describe('availability', () => {
    it('follows opening hours, breaks, leave and the service length', async () => {
      expect(await slots()).toHaveLength(29);
      expect((await slots()).at(0)).toBe('09:00');
      expect((await slots()).at(-1)).toBe('16:00');

      const other = await salon.hire('Ruwan', {}, [{ starts: '12:00', ends: '13:00' }]);
      const free = await slots({ employeeId: other });
      expect(free).toContain('11:00');
      expect(free).toContain('13:00');
      expect(free).not.toContain('11:15');
      expect(free).not.toContain('12:45');

      const leave = { startsAt: `${day()}T00:00`, endsAt: `${day()}T15:00` };
      await salon.api.post(`/employees/${other}/leave`).send(leave).expect(201);
      expect((await slots({ employeeId: other }))[0]).toBe('15:00');
      expect((await slots())[0]).toBe('09:00');
    });

    it('is empty when nobody can do the service', async () => {
      const colouring = await salon.addService({ name: 'Colouring' });
      expect(await slots({ serviceIds: colouring })).toEqual([]);
      expect(await slots({ serviceIds: `${salon.serviceId},${colouring}` })).toEqual([]);
      await salon.api.put(`/employees/${salon.employeeId}/schedule`).send({ workingHours: [] }).expect(200);
      expect(await slots()).toEqual([]);
    });

    it('keeps the buffers of both appointments free', async () => {
      const buffered = await salon.addService({ name: 'Colouring', bufferBeforeMinutes: 15, bufferAfterMinutes: 30 });
      const person = await salon.hire('Ruwan', { serviceIds: [buffered] });
      await booked({ serviceIds: [buffered], employeeId: person, startsAt: `${day()}T12:00` });
      const free = await slots({ serviceIds: buffered, employeeId: person });
      expect(free).toContain('10:15');
      expect(free).not.toContain('10:30');
      expect(free).not.toContain('13:30');
      expect(free).toContain('13:45');
    });

    it('applies the booking rules on the server', async () => {
      await (await salon.settings({ maxAdvanceDays: 10, minNoticeMinutes: 60, slotMinutes: 30 })).body;
      expect(await slots()).toHaveLength(15);
      expect(await slots({ date: day(11) })).toEqual([]);
      expect(codeOf(await salon.book({ startsAt: `${day(11)}T10:00` }).expect(409))).toBe('APPOINTMENT_SLOT_UNAVAILABLE');
      expect(codeOf(await salon.book({ startsAt: `${day()}T10:15` }).expect(409))).toBe('APPOINTMENT_SLOT_UNAVAILABLE');
      expect(codeOf(await salon.book({ startsAt: `${day(-1)}T10:00` }).expect(409))).toBe('APPOINTMENT_SLOT_UNAVAILABLE');
      await salon.settings({ minNoticeMinutes: 8 * 24 * 60 });
      expect(await slots()).toEqual([]);
      expect((await salon.settings({ slotMinutes: 7 })).status).toBe(400);
    });

    it.each([{ date: '2026-02-30' }, { serviceIds: 'x' }, { serviceIds: '-'.repeat(36) }, { branchId: randomUUID() }, { employeeId: 'x' }])(
      'refuses %j',
      async (change) => {
        const query = new URLSearchParams({ branchId: salon.branchId, serviceIds: salon.serviceId, date: day(), ...change } as Record<string, string>);
        await pub(`/salons/${salon.slug}/availability?${query}`).expect(400);
      },
    );
  });

  describe('booking', () => {
    it('works for a guest, using prices and durations from the server', async () => {
      const response = await salon.book({ note: 'First visit' }).expect(201);
      const booking = dataOf<NewBookingDto>(response);
      expect(booking).toMatchObject({
        status: 'CONFIRMED',
        startsAt: `${day()}T10:00`,
        endsAt: `${day()}T11:00`,
        totalPrice: '2500.00',
        currency: 'LKR',
        items: [{ name: 'Haircut', durationMinutes: 60, price: '2500.00' }],
        staffName: 'Nimali',
        note: 'First visit',
        canChange: true,
      });
      expect(await slots()).not.toContain('10:00');

      const read = (token?: string) => {
        const request = pub(`/appointments/${booking.reference}`);
        return token ? request.set('X-Booking-Token', token) : request;
      };
      const { token, ...shown } = booking;
      expect(dataOf(await read(token).expect(200))).toEqual(shown);
      const missing = errorOf(await pub('/appointments/AAAAAAAAAA').set('X-Booking-Token', token).expect(404));
      for (const wrong of [undefined, 'nope', `${token.slice(0, -2)}xx`]) {
        expect(errorOf(await read(wrong).expect(404))).toMatchObject({ code: missing.code, message: missing.message });
      }
    });

    it.each([
      ['price', '1'],
      ['totalPrice', '1'],
      ['durationMinutes', 5],
      ['status', 'COMPLETED'],
      ['tenantId', randomUUID()],
      ['staffNote', 'x'],
    ])('refuses a client-supplied %s', async (field, value) => {
      await salon.book({ [field]: value }).expect(400);
    });

    it('validates what is booked', async () => {
      const rival = await openSalon(t);
      const hidden = await salon.addService({ name: 'Staff only', isPublic: false });
      const otherBranch = await salon.addBranch('Kandy');
      expect(fieldsOf(await salon.book({ branchId: rival.branchId }).expect(400))).toEqual(['branchId']);
      for (const change of [{ serviceIds: [rival.serviceId] }, { serviceIds: [hidden] }, { branchId: otherBranch }]) {
        expect(fieldsOf(await salon.book(change).expect(400))).toEqual(['serviceIds']);
      }
      await salon.book({ employeeId: rival.employeeId }).expect(409);
      for (const change of [{ phone: '123' }, { phone: null }, { serviceIds: [] }, { fullName: ' ' }, { startsAt: 'soon' }, { email: 'x' }]) {
        await salon.book(change).expect(400);
      }
      expect(await t.prisma.appointment.count({ where: { tenantId: salon.tenantId } })).toBe(0);
    });

    it('books several services one after another', async () => {
      const wash = await salon.addService({ name: 'Wash', durationMinutes: 15, price: '499.99' });
      await salon.api
        .put(`/employees/${salon.employeeId}`)
        .send({ fullName: 'Nimali', branchIds: [salon.branchId], serviceIds: [salon.serviceId, wash] })
        .expect(200);
      const booking = await booked({ serviceIds: [wash, salon.serviceId.toUpperCase()] });
      expect(booking).toMatchObject({ endsAt: `${day()}T11:15`, totalPrice: '2999.99' });
      expect(booking.items.map((i) => i.name)).toEqual(['Wash', 'Haircut']);
    });

    it('does not book twice when the same request is sent again', async () => {
      const requestId = randomUUID();
      const responses = await Promise.all(Array.from({ length: 5 }, () => salon.book({ requestId })));
      expect(statuses(responses)).toEqual([201, 201, 201, 201, 201]);
      expect(new Set(responses.map((r) => dataOf<NewBookingDto>(r).reference)).size).toBe(1);
      expect(await t.prisma.appointment.count({ where: { tenantId: salon.tenantId } })).toBe(1);
    });

    it('keeps the agreed price when the service changes later', async () => {
      const { reference, token } = await booked();
      await salon.api
        .put(`/services/${salon.serviceId}`)
        .send({ name: 'Cut', durationMinutes: 30, price: '9999', branchIds: [salon.branchId] })
        .expect(200);
      const now = dataOf<CustomerBookingDto>(await pub(`/appointments/${reference}`).set('X-Booking-Token', token).expect(200));
      expect(now).toMatchObject({ totalPrice: '2500.00', endsAt: `${day()}T11:00`, items: [{ name: 'Haircut' }] });
    });

    it('waits for the salon when it confirms bookings itself', async () => {
      await salon.settings({ autoConfirm: false });
      const { id, status } = await booked();
      expect(status).toBe('PENDING');
      expect(await slots()).not.toContain('10:00');
      expect(dataOf<AppointmentDetailsDto>(await salon.api.post(`/appointments/${id}/confirm`).expect(200)).status).toBe('CONFIRMED');
    });
  });

  describe('double booking', () => {
    it('gives one slot to exactly one of many simultaneous customers', async () => {
      const responses = await Promise.all(Array.from({ length: 12 }, () => salon.book()));
      expect(statuses(responses)).toEqual([201, ...Array<number>(11).fill(409)]);
      expect(codeOf(responses.find((r) => r.status === 409)!)).toBe('APPOINTMENT_SLOT_UNAVAILABLE');
    });

    it('also refuses simultaneous bookings that only partly overlap', async () => {
      const times = ['10:00', '10:15', '10:30', '10:45'];
      const responses = await Promise.all(times.map((time) => salon.book({ startsAt: `${day()}T${time}` })));
      expect(statuses(responses)).toEqual([201, 409, 409, 409]);
    });

    it('fills every person once when anyone may do it', async () => {
      await Promise.all([salon.hire('Ruwan'), salon.hire('Sithara')]);
      const responses = await Promise.all(Array.from({ length: 8 }, () => salon.book({ employeeId: null })));
      expect(statuses(responses)).toEqual([201, 201, 201, 409, 409, 409, 409, 409]);
      const names = responses.filter((r) => r.status === 201).map((r) => dataOf<NewBookingDto>(r).staffName);
      expect(new Set(names).size).toBe(3);
    });

    it('covers customers and staff booking at the same time', async () => {
      const responses = await Promise.all([salon.book(), salon.manual(), salon.book(), salon.manual()]);
      expect(statuses(responses)).toEqual([201, 409, 409, 409]);
    });

    it('lets one of two people move to the same free time', async () => {
      const [a, b] = [await booked({ startsAt: `${day()}T10:00` }), await booked({ startsAt: `${day()}T12:00` })];
      const move = (id: string) => salon.api.post(`/appointments/${id}/reschedule`).send({ startsAt: `${day()}T14:00` });
      expect(statuses(await Promise.all([move(a.id), move(b.id)]))).toEqual([200, 409]);
    });

    // Bypasses the application, so only the constraint can stop it.
    it('is impossible in the database itself', async () => {
      const { id } = await booked();
      const row = await t.prisma.appointment.findUniqueOrThrow({ where: { id }, omit: { id: true, requestId: true, reference: true } });
      const insert = (change: object) => t.prisma.appointment.create({ data: { ...row, reference: randomUUID(), ...change } });
      const shift = (hours: number) =>
        Object.fromEntries(
          (['startsAt', 'endsAt', 'blockedFrom', 'blockedUntil'] as const).map((k) => [k, new Date(row[k].getTime() + hours * 3_600_000)]),
        );
      await expect(insert({})).rejects.toThrow(/appointments_no_overlap/);
      await expect(insert(shift(0.5))).rejects.toThrow(/appointments_no_overlap/);
      await insert(shift(1));
      await insert({ status: 'CANCELLED' });
      const raced = await Promise.allSettled(Array.from({ length: 4 }, () => insert(shift(3))));
      expect(raced.filter((r) => r.status === 'fulfilled')).toHaveLength(1);

      const { BookingEngine } = await import('../src/appointments/booking-engine.js');
      const engine = t.app.get(BookingEngine);
      const refused = engine.transaction(salon.tenantId, (tx) => tx.appointment.create({ data: { ...row, reference: randomUUID() } }));
      await expect(refused).rejects.toMatchObject({ code: 'APPOINTMENT_SLOT_UNAVAILABLE' });
    });
  });
});
