import { randomUUID } from 'node:crypto';
import { addDays, toLocalTime } from '../src/common/time/zoned-time.js';
import type { EmployeeDto } from '../src/employees/employee.dto.js';
import { dataOf, type TestApp } from './harness.js';

export const WEEK = [1, 2, 3, 4, 5, 6, 7];
export const today = () => toLocalTime(new Date(), 'Asia/Colombo').slice(0, 10);
/** Far enough ahead for every rule, so the tests do not depend on the time of day. */
export const day = (offset = 7) => addDays(today(), offset);

/** A published salon with one branch, one 60 minute service and one person, open every day. */
export async function openSalon(t: TestApp, hours = { from: '09:00', to: '17:00' }) {
  const { owner, tenantId } = await t.createTenant(`Glow ${randomUUID().slice(0, 8)}`);
  const api = t.as(owner, tenantId);
  const idOf = (response: Parameters<typeof dataOf>[0]) => dataOf<{ id: string }>(response).id;
  const addBranch = async (city = 'Colombo') =>
    idOf(
      await api
        .post('/branches')
        .send({ name: city, address: '1 Main Street', city, openingHours: WEEK.map((weekday) => ({ weekday, opens: hours.from, closes: hours.to })) })
        .expect(201),
    );
  const branchId = await addBranch();
  const addService = async (change: object = {}) =>
    idOf(await api.post('/services').send({ name: 'Haircut', durationMinutes: 60, price: '2500', branchIds: [branchId], ...change }).expect(201));
  const serviceId = await addService();
  const hire = async (fullName = 'Nimali', change: object = {}, breaks: object[] = []) => {
    const employee = dataOf<EmployeeDto>(
      await api.post('/employees').send({ fullName, branchIds: [branchId], serviceIds: [serviceId], ...change }).expect(201),
    );
    const workingHours = WEEK.map((weekday) => ({ branchId, weekday, starts: hours.from, ends: hours.to, breaks }));
    await api.put(`/employees/${employee.id}/schedule`).send({ workingHours }).expect(200);
    return employee.id;
  };
  const employeeId = await hire();
  const { slug } = dataOf<{ slug: string }>(await api.get('/salon/profile').expect(200));
  const profile = { name: `Glow ${slug}`, slug, description: 'Hair', phone: '0112345678', categories: ['hair-salon'] };
  await api.put('/salon/profile').send(profile).expect(200);
  await api.post('/salon/publish').expect(200);

  const manualBody = (change: object = {}) => ({
    branchId,
    serviceIds: [serviceId],
    employeeId,
    startsAt: `${day()}T10:00`,
    requestId: randomUUID(),
    fullName: 'Kamala Perera',
    phone: '0771234567',
    ...change,
  });
  const booking = (change: object = {}) => ({ salonSlug: slug, ...manualBody(change) });
  /** As a guest. */
  const book = (change: object = {}) => t.http().post('/api/v1/public/appointments').send(booking(change));
  const manual = (change: object = {}) => api.post('/appointments').send(manualBody(change));
  const settings = async (change: object) => {
    const current = dataOf<object>(await api.get('/salon/booking-settings').expect(200));
    return api.put('/salon/booking-settings').send({ ...current, ...change });
  };
  return { owner, tenantId, api, slug, branchId, serviceId, employeeId, addBranch, addService, hire, booking, book, manualBody, manual, settings };
}
export type Salon = Awaited<ReturnType<typeof openSalon>>;
