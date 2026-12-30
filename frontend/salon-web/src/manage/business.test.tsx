import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { todayIn } from '../booking/format';
import type { TenantRole } from '../lib/api';
import { click, type Handler, ok, start, type, user } from '../test/start';
import { addDays } from './schedule';

const T = 'tenant-1';
const TODAY = todayIn('Asia/Colombo');
const open = (path: string, api: Record<string, Handler[]>, role: TenantRole = 'SALON_OWNER') => {
  const memberships = [{ tenantId: T, tenantName: 'Glow', tenantStatus: 'ACTIVE', roles: [role] }];
  return start(`/manage/${T}${path}`, { refresh: [ok({ accessToken: 'token', user: { ...user, memberships } })], ...api });
};
const page = (...items: object[]) => ok({ items, page: 1, pageSize: 20, total: items.length });
const tenant = ok({ id: T, name: 'Glow', timezone: 'Asia/Colombo', currency: 'LKR' });
const summary = {
  today: TODAY,
  currency: 'LKR',
  todayTotal: 4,
  todayCompleted: 1,
  todayRemaining: 2,
  todayNoShows: 1,
  todayBookedValue: '7500.00',
  waiting: 2,
  nextSevenDays: 9,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('dashboard', () => {
  const profile = ok({ onboarding: [], publishedAt: '2026-01-01T00:00:00Z' });
  it('shows managers the day and what waits for them', async () => {
    open('', { 'GET /salon/profile': [profile], 'GET /reports/summary': [ok(summary)] }, 'SALON_MANAGER');
    expect(await screen.findByText(/2 bookings are waiting/)).toBeTruthy();
    expect(screen.getByText('Booking value').nextSibling?.textContent).toMatch(/7,500\.00/);
    expect(screen.queryByRole('link', { name: 'Activity' })).toBeNull();
  });
  it('is not loaded for employees', async () => {
    const { count } = open('', { 'GET /salon/profile': [profile] }, 'EMPLOYEE');
    await screen.findByText(/Your profile is/);
    expect(count('GET /reports/summary')).toBe(0);
    for (const name of ['Customers', 'Reports', 'Activity']) expect(screen.queryByRole('link', { name })).toBeNull();
  });
});

describe('customers', () => {
  const kamala = { id: 'c1', fullName: 'Kamala', phone: '+94771234567', email: null };
  const details = { ...kamala, note: null, completed: 3, cancelled: 0, noShows: 1, upcoming: 0 };

  it('searches, opens a customer and saves a note', async () => {
    const { calls } = open('/customers', {
      'GET /customers?page=1': [page()],
      'GET /customers?q=077&page=1': [page(kamala)],
      'GET /customers/c1': [ok(details), ok({ ...details, note: 'Likes tea' })],
      'GET /customers/c1/appointments?page=1': [page()],
      'PUT /customers/c1/note': [ok(details)],
    });
    expect(await screen.findByText(/No customers yet/)).toBeTruthy();
    type('Name, phone number or email', ' 077 ');
    fireEvent.submit(screen.getByRole('search'));
    fireEvent.click(await screen.findByRole('link', { name: 'Kamala' }));
    expect(await screen.findByRole('link', { name: '+94771234567' })).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save note' }).disabled).toBe(true);
    type('Note', 'Likes tea');
    click('Save note');
    await vi.waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save note' }).disabled).toBe(true));
    expect(calls.find((c) => c.path === 'PUT /customers/c1/note')?.body).toEqual({ note: 'Likes tea' });
  });
});

describe('reports', () => {
  const query = (more: object = {}) => new URLSearchParams({ from: addDays(TODAY, -29), to: TODAY, groupBy: 'day', ...more }).toString();
  const base = { 'GET /tenant': [tenant], 'GET /branches?page=1&pageSize=100': [page({ id: 'b1', name: 'Colombo' })] };
  const appointments = ok({
    currency: 'LKR',
    periods: [{ period: '2026-01-01', upcoming: 0, completed: 3, cancelled: 1, noShow: 0 }],
    services: [{ name: 'Haircut', booked: 3 }],
    employees: [{ name: 'Nimali', completed: 3, noShow: 0, completedValue: '7500.00' }],
    retention: { customers: 3, returning: 1 },
  });
  const revenue = ok({
    currency: 'LKR',
    periods: [{ period: '2026-01-01', booked: '7500.00', completed: '7500.00' }],
    total: { period: '2026-01-01', booked: '7500.00', completed: '7500.00' },
  });

  it('shows figures, says that they are not payments, and groups by month', async () => {
    open('/reports', {
      ...base,
      [`GET /reports/appointments?${query()}`]: [appointments],
      [`GET /reports/revenue?${query()}`]: [revenue],
      [`GET /reports/appointments?${query({ groupBy: 'month' })}`]: [appointments],
      [`GET /reports/revenue?${query({ groupBy: 'month' })}`]: [revenue],
    });
    expect(await screen.findByText('1 (33%)')).toBeTruthy();
    expect(screen.getByText(/not money received/)).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Appointments' })).getByRole('rowheader', { name: '1 January 2026' })).toBeTruthy();
    type('Group by', 'month');
    expect(await screen.findByRole('rowheader', { name: 'January 2026' })).toBeTruthy();
  });

  it('explains a range that cannot be shown, without asking the server', async () => {
    const { count } = open('/reports', {
      ...base,
      [`GET /reports/appointments?${query()}`]: [appointments],
      [`GET /reports/revenue?${query()}`]: [revenue],
    });
    await screen.findByText('1 (33%)');
    type('First day', addDays(TODAY, -366));
    expect(screen.getByRole('alert').textContent).toBe('Choose at most 366 days.');
    type('First day', addDays(TODAY, 1));
    expect(screen.getByRole('alert').textContent).toMatch(/must not be before/);
    expect(count(`GET /reports/revenue?${query()}`)).toBe(1);
  });
});

it('lists activity in plain words', async () => {
  open('/activity', {
    'GET /tenant': [tenant],
    'GET /audit-logs?page=1&pageSize=20': [
      page({ id: '1', action: 'salon.booking_settings_updated', actorName: 'Nimali', createdAt: '2026-01-31T03:30:00.000Z' }),
    ],
  });
  expect(await screen.findByText('Salon: booking settings updated')).toBeTruthy();
  expect(screen.getByText('31 Jan 2026, 09:00 by Nimali')).toBeTruthy();
});
