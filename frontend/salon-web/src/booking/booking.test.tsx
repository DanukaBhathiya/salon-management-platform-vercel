import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '../manage/schedule';
import { click, fail, type Handler, ok, session, start, type, visitor } from '../test/start';
import { formatWhen, todayIn } from './format';

const TODAY = todayIn('Asia/Colombo');
const TOMORROW = addDays(TODAY, 1);
const salon = {
  name: 'Glow',
  slug: 'glow',
  description: null,
  phone: '+94112345678',
  email: null,
  categories: ['Hair salon'],
  timezone: 'Asia/Colombo',
  currency: 'LKR',
  booking: { maxAdvanceDays: 60, changeNoticeMinutes: 120, autoConfirm: true },
  branches: [{ id: 'b1', name: 'Colombo', address: '1 Main Street', city: 'Colombo', phone: null, openingHours: [] }],
  services: [
    { id: 's1', name: 'Haircut', description: null, category: null, durationMinutes: 60, price: '2500.00', branchIds: ['b1'] },
    { id: 's2', name: 'Colouring', description: null, category: null, durationMinutes: 90, price: '9000.00', branchIds: ['b1'] },
  ],
  staff: [
    { id: 'e1', name: 'Nimali', jobTitle: null, photoUrl: null, branchIds: ['b1'], serviceIds: ['s1', 's2'] },
    { id: 'e2', name: 'Ruwan', jobTitle: null, photoUrl: null, branchIds: ['b1'], serviceIds: ['s1'] },
  ],
  logoUrl: null,
  galleryUrls: [],
};
const booking = {
  id: 'a1',
  reference: 'ABCDEFGHJK',
  status: 'CONFIRMED',
  salon: { name: 'Glow', slug: 'glow', phone: '+94112345678' },
  branch: { name: 'Colombo', address: '1 Main Street', city: 'Colombo', phone: null },
  staffName: 'Nimali',
  startsAt: `${TOMORROW}T10:00`,
  endsAt: `${TOMORROW}T11:00`,
  timezone: 'Asia/Colombo',
  items: [{ name: 'Haircut', durationMinutes: 60, price: '2500.00' }],
  totalPrice: '2500.00',
  currency: 'LKR',
  note: null,
  canChange: true,
  changeUntil: `${TOMORROW}T08:00`,
};
const free = (date: string, ...times: string[]) => ok({ date, timezone: 'Asia/Colombo', slots: times.map((t) => `${date}T${t}`) });
const slots = (serviceIds: string, date = TODAY, employeeId?: string) =>
  `GET /public/salons/glow/availability?${new URLSearchParams({ branchId: 'b1', serviceIds, date, ...(employeeId ? { employeeId } : {}) })}`;
const SALON = 'GET /public/salons/glow';
const CREATE = 'POST /public/appointments';
const GUEST = '/public/appointments/ABCDEFGHJK';

const open = async (api: Record<string, Handler[]>) => {
  const started = start('/salons/glow/book', { refresh: [visitor], [SALON]: [ok(salon)], ...api });
  fireEvent.click(await screen.findByLabelText(/^Haircut/));
  return started;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('salon search', () => {
  it('keeps the filters in the address and lists the results', async () => {
    const page = (...items: object[]) => ok({ items, page: 1, pageSize: 20, total: items.length });
    start('/', {
      refresh: [visitor],
      'GET /salon-categories': [ok([{ code: 'hair-salon', name: 'Hair salon' }])],
      'GET /public/salons?': [page()],
      'GET /public/salons?q=glow&category=hair-salon': [page({ ...salon, cities: ['Colombo'] })],
    });
    expect(await screen.findByText('No salons found. Try a wider search.')).toBeTruthy();
    await screen.findByRole('option', { name: 'Hair salon' });
    type('Salon or service', ' glow ');
    type('Category', 'hair-salon');
    fireEvent.submit(screen.getByRole('search'));
    expect((await screen.findByRole('link', { name: 'Glow' })).getAttribute('href')).toBe('/salons/glow');
    expect(screen.getByText('Hair salon · Colombo')).toBeTruthy();
  });
});

describe('booking as a guest', () => {
  it('goes from a service to a confirmed booking', async () => {
    const { calls } = await open({
      [slots('s1')]: [free(TODAY)],
      [slots('s1', TOMORROW)]: [free(TOMORROW, '10:00', '10:15')],
      [CREATE]: [ok({ ...booking, token: 'secret' })],
      [`GET ${GUEST}`]: [ok(booking)],
    });
    expect(await screen.findByText(/No free times on/)).toBeTruthy();
    type('Date', TOMORROW);
    fireEvent.click(await screen.findByLabelText('10:00'));
    await screen.findByLabelText('Name');
    type('Name', 'Kamala');
    type('Phone number', '0771234567');
    click('Book appointment');

    expect(await screen.findByText(/We have your booking/)).toBeTruthy();
    expect(await screen.findByText('ABCDEFGHJK')).toBeTruthy();
    expect(calls.find((c) => c.path === CREATE)?.body).toMatchObject({
      salonSlug: 'glow',
      branchId: 'b1',
      serviceIds: ['s1'],
      employeeId: null,
      startsAt: `${TOMORROW}T10:00`,
      fullName: 'Kamala',
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
    });
    expect(calls.find((c) => c.path === `GET ${GUEST}`)?.headers['X-Booking-Token']).toBe('secret');
  });

  it('offers only people who can do every chosen service, and forgets a time that no longer applies', async () => {
    await open({ [slots('s1')]: [free(TODAY, '23:00')], [slots('s1', TODAY, 'e2')]: [free(TODAY, '23:00')], [slots('s1,s2')]: [free(TODAY, '22:00')] });
    type('Person', 'e2');
    fireEvent.click(await screen.findByLabelText('23:00'));
    expect(await screen.findByRole('button', { name: 'Book appointment' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/^Colouring/));
    await screen.findByLabelText('22:00');
    expect(screen.queryByRole('button', { name: 'Book appointment' })).toBeNull();
    expect(within(screen.getByLabelText('Person')).queryByRole('option', { name: 'Ruwan' })).toBeNull();
    expect(screen.getByText(/2 h 30 min/)).toBeTruthy();
  });

  it('asks for another time when someone else was faster, with fresh times', async () => {
    const { count } = await open({
      [slots('s1')]: [free(TODAY, '22:00', '23:00'), free(TODAY, '23:00')],
      [CREATE]: [fail(409, 'APPOINTMENT_SLOT_UNAVAILABLE', 'The selected time is no longer available.')],
    });
    fireEvent.click(await screen.findByLabelText('22:00'));
    await screen.findByLabelText('Name');
    type('Name', 'Kamala');
    type('Phone number', '0771234567');
    click('Book appointment');
    expect((await screen.findByRole('alert')).textContent).toBe('The selected time is no longer available.');
    await waitFor(() => expect(screen.queryByLabelText('22:00')).toBeNull());
    expect(count(CREATE)).toBe(1);
  });

  it('sends the same request ID again after a lost answer, so that it cannot book twice', async () => {
    const { calls } = await open({
      [slots('s1')]: [free(TODAY, '23:00')],
      [CREATE]: [fail(503, 'SERVICE_UNAVAILABLE', 'Please try again in a moment.'), ok({ ...booking, token: 'secret' })],
      [`GET ${GUEST}`]: [ok(booking)],
    });
    fireEvent.click(await screen.findByLabelText('23:00'));
    await screen.findByLabelText('Name');
    type('Name', 'Kamala');
    type('Phone number', '0771234567');
    click('Book appointment');
    await screen.findByText('Please try again in a moment.');
    click('Book appointment');
    await screen.findByText('ABCDEFGHJK');
    const ids = calls.filter((c) => c.path === CREATE).map((c) => (c.body as { requestId: string }).requestId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });
});

describe('booking when signed in', () => {
  it('fills in the known details', async () => {
    await open({
      refresh: [session],
      [slots('s1')]: [free(TODAY, '23:00')],
      'GET /customers/me': [ok({ fullName: 'Nimali', phone: '+94771234567' })],
    });
    fireEvent.click(await screen.findByLabelText('23:00'));
    expect((await screen.findByLabelText<HTMLInputElement>('Phone number')).value).toBe('+94771234567');
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Nimali');
    expect(screen.queryByText(/sign in first/)).toBeNull();
  });
});

describe('an existing booking', () => {
  const view = (api: Record<string, Handler[]>) => start('/bookings/ABCDEFGHJK#token=secret', { refresh: [visitor], ...api });

  it('can be cancelled after a question', async () => {
    const { count } = view({ [`GET ${GUEST}`]: [ok(booking)], [`POST ${GUEST}/cancel`]: [ok({ ...booking, status: 'CANCELLED', canChange: false })] });
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    expect(count(`POST ${GUEST}/cancel`)).toBe(0);
    click('Yes, cancel it');
    expect(await screen.findByText('Cancelled')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change the time' })).toBeNull();
  });

  it('can be moved to another time', async () => {
    const moved = { ...booking, startsAt: `${TOMORROW}T15:00`, endsAt: `${TOMORROW}T16:00` };
    const { calls } = view({
      [`GET ${GUEST}`]: [ok(booking)],
      [`GET ${GUEST}/availability?date=${TOMORROW}`]: [free(TOMORROW, '15:00')],
      [`POST ${GUEST}/reschedule`]: [ok(moved)],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Change the time' }));
    fireEvent.click(await screen.findByLabelText('15:00'));
    click('Move booking');
    expect(await screen.findByText(new RegExp(formatWhen(moved.startsAt)))).toBeTruthy();
    expect(calls.at(-1)).toMatchObject({ body: { startsAt: `${TOMORROW}T15:00` }, headers: { 'X-Booking-Token': 'secret' } });
  });

  it('points to the salon when it is too late to change', async () => {
    view({ [`GET ${GUEST}`]: [ok({ ...booking, canChange: false })] });
    expect(await screen.findByText(/Contact the salon on \+94112345678/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
  });
});
