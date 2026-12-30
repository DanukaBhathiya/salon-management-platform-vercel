import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TenantRole } from '../lib/api';
import { click, fail, type Handler, ok, start, type, user } from '../test/start';

import { subscription } from '../test/plans';

const T = 'tenant-1';
const BASE = `/manage/${T}`;
const as = (role: TenantRole, tenantStatus = 'ACTIVE') =>
  ok({
    accessToken: 'token',
    user: { ...user, emailVerified: true, memberships: [{ tenantId: T, tenantName: 'Glow', tenantStatus, roles: [role] }] },
  });
const branch = { id: 'b1', name: 'Colombo', address: '10 Galle Road', city: 'Colombo', phone: null, status: 'ACTIVE', openingHours: [] };
const profile = (done: boolean, publishedAt: string | null = null) => ({
  name: 'Glow',
  slug: 'glow',
  description: 'Hello',
  phone: null,
  email: null,
  categories: ['hair-salon'],
  publishedAt,
  logo: null,
  gallery: [],
  onboarding: ['PROFILE', 'CATEGORY', 'BRANCH', 'SERVICE', 'STAFF'].map((step) => ({ step, done })),
});
const summary = {
  today: '2026-01-31',
  currency: 'LKR',
  todayTotal: 0,
  todayCompleted: 0,
  todayRemaining: 0,
  todayNoShows: 0,
  todayBookedValue: '0.00',
  waiting: 0,
  nextSevenDays: 0,
};
const open = (path: string, api: Record<string, Handler[]>, role: TenantRole = 'SALON_OWNER') =>
  start(`${BASE}${path}`, { refresh: [as(role)], 'GET /reports/summary': [ok(summary)], 'GET /subscription': [ok(subscription)], ...api });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('choosing a business', () => {
  it('adds a business, then opens it', async () => {
    const { calls } = start('/businesses/new', {
      refresh: [ok({ accessToken: 't', user: { ...user, emailVerified: true } }), as('SALON_OWNER')],
      'POST /tenants': [ok({ id: T })],
      'GET /salon/profile': [ok(profile(false))],
    });
    await screen.findByLabelText('Business name');
    type('Business name', ' Glow ');
    click('Add business');
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeTruthy();
    expect(calls.find((c) => c.path === 'POST /tenants')?.body).toEqual({ name: 'Glow' });
    expect(calls.at(-1)?.tenantId).toBe(T);
  });

  it('does not load a business the user cannot use', async () => {
    const { calls } = start('/manage/other', { refresh: [as('SALON_OWNER')] });
    expect(await screen.findByRole('heading', { name: 'Business not found' })).toBeTruthy();
    expect(calls).toHaveLength(1);
    cleanup();
    start(BASE, { refresh: [as('SALON_OWNER', 'SUSPENDED')] });
    expect(await screen.findByRole('heading', { name: 'This business is not active' })).toBeTruthy();
  });
});

describe('publishing', () => {
  const publishButton = () => screen.findByRole<HTMLButtonElement>('button', { name: 'Publish profile' });

  it('waits until setup is complete', async () => {
    open('', { 'GET /salon/profile': [ok(profile(false))] });
    expect((await publishButton()).disabled).toBe(true);
  });

  it('publishes, then asks before unpublishing', async () => {
    const { count } = open('', {
      'GET /salon/profile': [ok(profile(true)), ok(profile(true, '2026-01-01T00:00:00Z'))],
      'POST /salon/publish': [ok()],
      'POST /salon/unpublish': [ok()],
    });
    fireEvent.click(await publishButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }));
    expect(count('POST /salon/unpublish')).toBe(0);
    click('Yes, unpublish');
    await waitFor(() => expect(count('POST /salon/unpublish')).toBe(1));
  });
});

describe('branches', () => {
  it('saves opening hours, including midnight and copied days', async () => {
    const { calls } = open('/branches/new', {
      'POST /branches': [ok(branch)],
      'GET /branches?page=1&pageSize=20': [ok({ items: [branch], page: 1, pageSize: 20, total: 1 })],
    });
    await screen.findByLabelText('Branch name');
    type('Branch name', 'Colombo');
    type('Address', '10 Galle Road');
    type('City or town', 'Colombo');
    click('Add hours on Monday');
    type('Monday closes', '00:00');
    click('Copy to every day');
    click('Remove Sunday 09:00 to 24:00');
    click('Save branch');
    expect(await screen.findByRole('link', { name: 'Colombo' })).toBeTruthy();
    const body = calls.find((c) => c.path === 'POST /branches')?.body as { openingHours: object[] };
    expect(body.openingHours).toEqual([1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '09:00', closes: '24:00' })));
  });

  it('explains overlapping or incomplete hours without sending them', async () => {
    const { count } = open('/branches/new', { 'POST /branches': [ok(branch)] });
    await screen.findByLabelText('Branch name');
    type('Branch name', 'Colombo');
    type('Address', '10 Galle Road');
    type('City or town', 'Colombo');
    click('Add hours on Monday');
    click('Add hours on Monday');
    click('Save branch');
    expect(await screen.findByText('Enter both times for every period')).toBeTruthy();
    type('Monday opens (2)', '17:00');
    type('Monday closes (2)', '20:00');
    expect(await screen.findByText('Opening hours on one day must not overlap')).toBeTruthy();
    expect(count('POST /branches')).toBe(0);
  });

  it('shows a server error for a nested field on its control', async () => {
    open('/branches/b1', {
      'GET /branches/b1': [ok(branch)],
      'PUT /branches/b1': [
        fail(400, 'VALIDATION_FAILED', 'Check the highlighted fields.', [{ field: 'openingHours.0.opens', message: 'Bad time' }]),
      ],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Save branch' }));
    expect(await screen.findByText('Bad time')).toBeTruthy();
  });

  it('opens with the latest values when someone else changed them', async () => {
    const renamed = { ...branch, name: 'Kandy' };
    open('/branches/b1', {
      'GET /branches/b1': [ok(branch), ok(renamed)],
      'GET /branches?page=1&pageSize=20': [ok({ items: [renamed], page: 1, pageSize: 20, total: 1 })],
    });
    fireEvent.click(await screen.findByRole('link', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Kandy' }));
    expect((await screen.findByLabelText<HTMLInputElement>('Branch name')).value).toBe('Kandy');
  });

  it('lets an employee look but not edit', async () => {
    open('/branches/b1', { 'GET /branches/b1': [ok(branch)] }, 'EMPLOYEE');
    const name = await screen.findByLabelText('Branch name');
    expect(name.matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save branch' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove branch' })).toBeNull();
  });
});

describe('services', () => {
  const service = {
    id: 's1',
    name: 'Haircut',
    description: null,
    category: null,
    durationMinutes: 75,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    price: '2500.00',
    currency: 'LKR',
    status: 'ACTIVE',
    isPublic: true,
    branchIds: ['b1'],
  };
  const formData = {
    'GET /branches?page=1&pageSize=100': [ok({ items: [branch], page: 1, pageSize: 100, total: 1 })],
    'GET /service-categories': [ok([{ id: 'c1', name: 'Hair' }])],
    'GET /tenant': [ok({ id: T, name: 'Glow', timezone: 'Asia/Colombo', currency: 'LKR' })],
  };
  const list = { 'GET /services?page=1&pageSize=20': [ok({ items: [service], page: 1, pageSize: 20, total: 1 })] };

  it('sends the price as exact text and other numbers as numbers', async () => {
    const { calls } = open('/services/new', { ...formData, ...list, 'POST /services': [ok(service)] });
    await screen.findByLabelText('Service name');
    type('Service name', 'Haircut');
    type('Price (LKR)', '2500.50');
    type('Duration (minutes)', '75');
    type('Category', 'c1');
    click('Save service');
    expect(await screen.findByRole('link', { name: 'Haircut' })).toBeTruthy();
    expect(calls.find((c) => c.path === 'POST /services')?.body).toMatchObject({
      price: '2500.50',
      durationMinutes: 75,
      categoryId: 'c1',
      branchIds: ['b1'],
      isPublic: true,
    });
    expect(screen.getByText('1 h 15 min')).toBeTruthy();
  });

  it('checks the price and duration', async () => {
    const { count } = open('/services/new', { ...formData, 'POST /services': [ok(service)] });
    await screen.findByLabelText('Service name');
    type('Price (LKR)', '25.999');
    type('Duration (minutes)', '');
    click('Save service');
    expect(await screen.findByText('Enter an amount such as 2500 or 2500.50')).toBeTruthy();
    expect(screen.getByText('Enter a whole number of minutes')).toBeTruthy();
    expect(count('POST /services')).toBe(0);
  });

  it('lets a manager edit services but not branches', async () => {
    open('/services', list, 'SALON_MANAGER');
    expect(await screen.findByRole('link', { name: 'Add a service' })).toBeTruthy();
    cleanup();
    open('/branches', { 'GET /branches?page=1&pageSize=20': [ok({ items: [], page: 1, pageSize: 20, total: 0 })] }, 'SALON_MANAGER');
    expect(await screen.findByText('No branches yet.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Add a branch' })).toBeNull();
  });

  it('adds a category and clears the field', async () => {
    open('/services/categories', { 'GET /service-categories': [ok([]), ok([{ id: 'c1', name: 'Hair' }])], 'POST /service-categories': [ok()] });
    await screen.findByText('No categories yet.');
    type('New category', 'Hair');
    click('Add category');
    expect(await screen.findByRole('button', { name: 'Delete Hair' })).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('New category').value).toBe(''));
  });
});

describe('profile', () => {
  it('saves the chosen categories and shows a taken address beside its field', async () => {
    const { calls } = open('/profile', {
      'GET /salon/profile': [ok(profile(false))],
      'GET /salon-categories': [ok([{ code: 'hair-salon', name: 'Hair salon' }, { code: 'nail-studio', name: 'Nail studio' }])],
      'GET /tenant': [ok({ id: T, name: 'Glow', timezone: 'Asia/Colombo', currency: 'LKR' })],
      'PUT /salon/profile': [
        fail(409, 'SLUG_TAKEN', 'This web address is already in use.', [{ field: 'slug', message: 'Address in use' }]),
        ok(profile(true)),
      ],
    });
    fireEvent.click(await screen.findByLabelText('Nail studio'));
    click('Save profile');
    expect(await screen.findByText('Address in use')).toBeTruthy();
    expect(calls.at(-1)?.body).toMatchObject({ categories: ['hair-salon', 'nail-studio'] });
    type('Web address', 'glow-two');
    click('Save profile');
    expect(await within(screen.getByRole('form', { name: 'Profile' })).findByText('Saved')).toBeTruthy();
  });
});

it('previews the salon as customers see it', async () => {
  open('/preview', {
    'GET /salon/preview': [
      ok({
        ...profile(true),
        categories: ['Hair salon'],
        timezone: 'Asia/Colombo',
        currency: 'LKR',
        branches: [{ ...branch, openingHours: [{ weekday: 1, opens: '09:00', closes: '18:00' }] }],
        services: [{ id: 's1', name: 'Haircut', description: null, category: 'Hair', durationMinutes: 30, price: '2500.00', branchIds: ['b1'] }],
        staff: [{ id: 'e1', name: 'Kamal', jobTitle: 'Stylist', photoUrl: null, branchIds: ['b1'], serviceIds: ['s1'] }],
        logoUrl: 'https://files.test/logo.webp',
        galleryUrls: ['https://files.test/1.webp'],
      }),
    ],
  });
  expect(await screen.findByText('09:00–18:00')).toBeTruthy();
  expect(screen.getByText(/LKR\s2,500\.00/)).toBeTruthy();
  expect(screen.getAllByText('Closed')).toHaveLength(6);
  expect(screen.getByText('Kamal')).toBeTruthy();
  expect(screen.getByAltText('Gallery image 1')).toBeTruthy();
});
