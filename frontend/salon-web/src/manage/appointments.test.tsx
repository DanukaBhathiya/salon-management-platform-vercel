import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDate, todayIn } from '../booking/format';
import type { TenantRole } from '../lib/api';
import { click, fail, type Handler, ok, start, type, user } from '../test/start';
import { addDays, isoWeekday } from './schedule';

const T = 'tenant-1';
const TODAY = todayIn('Asia/Colombo');
const TOMORROW = addDays(TODAY, 1);
const open = (path: string, api: Record<string, Handler[]>, role: TenantRole = 'SALON_OWNER') => {
  const memberships = [{ tenantId: T, tenantName: 'Glow', tenantStatus: 'ACTIVE', roles: [role] }];
  return start(`/manage/${T}${path}`, { refresh: [ok({ accessToken: 'token', user: { ...user, memberships } })], ...api });
};
const page = (...items: object[]) => ok({ items, page: 1, pageSize: 100, total: items.length, timezone: 'Asia/Colombo' });
const appointment = {
  id: 'a1',
  reference: 'ABCDEFGHJK',
  status: 'CONFIRMED',
  source: 'ONLINE',
  startsAt: `${TODAY}T10:00`,
  endsAt: `${TODAY}T11:00`,
  branch: { id: 'b1', name: 'Colombo' },
  employee: { id: 'e1', name: 'Nimali' },
  customer: { id: 'c1', name: 'Kamala', phone: '+94771234567', email: null },
  items: [{ name: 'Haircut', durationMinutes: 60, price: '2500.00' }],
  totalPrice: '2500.00',
  currency: 'LKR',
  customerNote: null,
  staffNote: null,
  actions: ['check-in', 'start', 'cancel', 'reschedule'],
  timezone: 'Asia/Colombo',
  messages: [
    { event: 'BOOKED', status: 'FAILED', at: `${TODAY}T08:00` },
    { event: 'REMINDER', status: 'PENDING', at: `${TODAY}T09:00` },
  ],
  history: [{ fromStatus: null, toStatus: 'CONFIRMED', previousStartsAt: null, actor: 'CUSTOMER', actorName: null, reason: null, at: `${TODAY}T08:00` }],
};
const tenant = ok({ id: T, name: 'Glow', timezone: 'Asia/Colombo', currency: 'LKR' });
const lists = {
  'GET /tenant': [tenant],
  'GET /branches?page=1&pageSize=100': [page({ id: 'b1', name: 'Colombo', city: 'Colombo', status: 'ACTIVE' })],
  'GET /services?page=1&pageSize=100': [
    page({ id: 's1', name: 'Haircut', durationMinutes: 60, price: '2500.00', branchIds: ['b1'], status: 'ACTIVE' }),
  ],
  'GET /employees?page=1&pageSize=100': [
    page({ id: 'e1', fullName: 'Nimali', branchIds: ['b1'], serviceIds: ['s1'], status: 'ACTIVE' }),
  ],
};
const dayOf = (date: string) => `GET /appointments?from=${date}&to=${date}&page=1&pageSize=50`;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('day list', () => {
  it("shows today in the salon's time zone, then other days", async () => {
    open('/appointments', { ...lists, [dayOf(TODAY)]: [page(appointment)], [dayOf(TOMORROW)]: [page()] });
    expect(await screen.findByRole('link', { name: 'Kamala' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: formatDate(TODAY) })).toBeTruthy();
    click('Next day');
    expect(await screen.findByText('No appointments on this day.')).toBeTruthy();
  });

  it('shows a week from Monday, and opens a day from it', async () => {
    const monday = addDays(TODAY, 1 - isoWeekday(TODAY));
    open(`/appointments?view=week&date=${TODAY}`, {
      ...lists,
      [`GET /appointments?from=${monday}&to=${addDays(monday, 6)}&page=1&pageSize=100`]: [page(appointment)],
      [dayOf(TODAY)]: [page(appointment)],
    });
    expect(await screen.findByRole('link', { name: 'Kamala' })).toBeTruthy();
    expect(screen.getAllByText('No appointments')).toHaveLength(6);
    click(formatDate(TODAY));
    expect(await screen.findByRole('heading', { name: formatDate(TODAY) })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Day' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('gives employees no controls for adding or filtering', async () => {
    open('/appointments', { 'GET /tenant': [tenant], [dayOf(TODAY)]: [page(appointment)] }, 'EMPLOYEE');
    await screen.findByRole('link', { name: 'Kamala' });
    expect(screen.queryByRole('link', { name: 'Add an appointment' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Booking settings' })).toBeNull();
  });
});

describe('one appointment', () => {
  const GET = 'GET /appointments/a1';

  it('shows which emails were sent, and says when one failed', async () => {
    open('/appointments/a1', { [GET]: [ok(appointment)] });
    expect(await screen.findByText(/^Could not be sent/)).toBeTruthy();
    expect(screen.getByText(/^Planned for/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Kamala' }).getAttribute('href')).toBe(`/manage/${T}/customers/c1`);
  });

  it('offers only the actions the server allows', async () => {
    const { count } = open('/appointments/a1', {
      [GET]: [ok(appointment), ok({ ...appointment, status: 'CHECKED_IN', actions: ['start'] })],
      'POST /appointments/a1/check-in': [ok()],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Customer arrived' }));
    expect(await screen.findByText('Arrived')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel appointment' })).toBeNull();
    expect(count('POST /appointments/a1/check-in')).toBe(1);
  });

  it('cancels with a reason', async () => {
    const { calls } = open('/appointments/a1', {
      [GET]: [ok(appointment), ok({ ...appointment, status: 'CANCELLED', actions: [] })],
      'POST /appointments/a1/cancel': [ok()],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel appointment' }));
    type('Reason (optional)', 'Closed');
    click('Yes, cancel it');
    expect(await screen.findByText('Cancelled')).toBeTruthy();
    expect(calls.find((c) => c.path === 'POST /appointments/a1/cancel')?.body).toEqual({ reason: 'Closed' });
  });

  it('explains when an action is refused', async () => {
    open('/appointments/a1', { [GET]: [ok(appointment)], 'POST /appointments/a1/start': [fail(409, 'X', 'This is not possible now.')] });
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    expect((await screen.findByRole('alert')).textContent).toBe('This is not possible now.');
  });
});

describe('adding an appointment', () => {
  it('sends the chosen time and customer', async () => {
    const query = new URLSearchParams({ branchId: 'b1', serviceIds: 's1', date: TODAY });
    const { calls } = open('/appointments/new', {
      ...lists,
      [`GET /appointments/availability?${query}`]: [ok({ date: TODAY, timezone: 'Asia/Colombo', slots: [`${TODAY}T10:00`] })],
      'POST /appointments': [ok(appointment)],
      'GET /appointments/a1': [ok(appointment)],
    });
    fireEvent.click(await screen.findByLabelText(/^Haircut/));
    fireEvent.click(await screen.findByLabelText('10:00'));
    type('Customer name', 'Kamala');
    click('Add appointment');
    expect(await screen.findByRole('heading', { name: 'History' })).toBeTruthy();
    expect(calls.find((c) => c.path === 'POST /appointments')?.body).toMatchObject({
      branchId: 'b1',
      serviceIds: ['s1'],
      employeeId: null,
      startsAt: `${TODAY}T10:00`,
      fullName: 'Kamala',
      sendReminder: true,
    });
  });
});

describe('booking settings', () => {
  it('shows hours and saves minutes', async () => {
    const settings = { slotMinutes: 15, minNoticeMinutes: 90, maxAdvanceDays: 60, changeNoticeMinutes: 120, autoConfirm: true, reminderHours: 24 };
    const { calls } = open('/appointments/settings', {
      ...lists,
      'GET /salon/booking-settings': [ok(settings)],
      'PUT /salon/booking-settings': [ok(settings)],
      [dayOf(TODAY)]: [page()],
    });
    expect((await screen.findByLabelText<HTMLInputElement>('Shortest notice for a booking (hours)')).value).toBe('1.5');
    type('Shortest notice to cancel or move (hours)', '24');
    type('Email a reminder before the appointment (hours)', '48');
    type('Offer a start time every', '30');
    fireEvent.click(screen.getByLabelText('Confirm online bookings automatically'));
    click('Save');
    await screen.findByText('No appointments on this day.');
    expect(calls.find((c) => c.path === 'PUT /salon/booking-settings')?.body).toEqual({
      slotMinutes: 30,
      minNoticeMinutes: 90,
      maxAdvanceDays: 60,
      changeNoticeMinutes: 1440,
      autoConfirm: false,
      reminderHours: 48,
    });
  });
});
