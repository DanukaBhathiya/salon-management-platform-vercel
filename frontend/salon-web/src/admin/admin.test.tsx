import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { free, invoice, pro } from '../test/plans';
import { click, type Handler, ok, session, start, type, user } from '../test/start';

const admin = ok({ accessToken: 'token', user: { ...user, emailVerified: true, platformRole: 'SUPER_ADMIN' } });
const open = (path: string, api: Record<string, Handler[]>) => start(`/admin${path}`, { refresh: [admin], ...api });
const page = (...items: object[]) => ok({ items, page: 1, pageSize: 20, total: items.length });
const tenant = {
  id: 't1',
  name: 'Glow',
  status: 'ACTIVE',
  planName: 'Free',
  planId: 'free',
  subscriptionState: 'ACTIVE',
  endsAt: null,
  createdAt: '2026-01-01T12:00:00.000Z',
  timezone: 'Asia/Colombo',
  owners: [{ fullName: 'Nimali', email: 'owner@salon.test' }],
  usage: { branches: 1, employees: 2, services: 5 },
  recentAppointments: 9,
  invoices: [],
};
const plans = [free, pro].map((p, index) => ({ ...p, isActive: true, sortOrder: index, businesses: 1 }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows nothing to anyone else, and asks the server for nothing', async () => {
  const { calls } = start('/admin', { refresh: [session] });
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  expect(calls.map((c) => c.path)).toEqual(['refresh']);
});

describe('businesses', () => {
  it('are found by name, and suspended only with a reason', async () => {
    const { calls } = open('/businesses', {
      'GET /admin/tenants?page=1': [page()],
      'GET /admin/tenants?q=glow&page=1': [page(tenant)],
      'GET /admin/tenants/t1': [ok(tenant), ok({ ...tenant, status: 'SUSPENDED' })],
      'GET /admin/plans': [ok(plans)],
      'POST /admin/tenants/t1/suspend': [ok()],
    });
    await screen.findByText('No businesses found.');
    type("Business name or owner's email", 'glow');
    fireEvent.submit(screen.getByRole('search'));
    fireEvent.click(await screen.findByRole('link', { name: 'Glow' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Suspend' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Yes, suspend' }).disabled).toBe(true);
    type('Reason', 'Unpaid');
    click('Yes, suspend');
    expect(await screen.findByRole('button', { name: 'Activate' })).toBeTruthy();
    expect(calls.find((c) => c.path === 'POST /admin/tenants/t1/suspend')?.body).toEqual({ reason: 'Unpaid' });
  });
});

describe('plans', () => {
  it('sends an empty limit as no limit', async () => {
    const { calls } = open('/plans/pro', { 'GET /admin/plans': [ok(plans)], 'PUT /admin/plans/pro': [ok()] });
    await screen.findByLabelText('Price');
    type('Price', '3000');
    type('Most active branches', '');
    type('Most active staff', '10');
    fireEvent.click(screen.getByLabelText('Email reminders for customers'));
    click('Save');
    await screen.findByRole('link', { name: 'Add a plan' });
    expect(calls.find((c) => c.path === 'PUT /admin/plans/pro')?.body).toMatchObject({
      price: '3000',
      branchLimit: null,
      employeeLimit: 10,
      serviceLimit: null,
      features: ['ADVANCED_REPORTS', 'REMINDERS'],
    });
  });
});

describe('payments', () => {
  it('are recorded with the bank reference', async () => {
    const { calls } = open('/payments', {
      'GET /admin/payments?status=OPEN&page=1': [page({ ...invoice, tenantId: 't1', tenantName: 'Glow', reference: null, paidAt: null }), page()],
      'POST /admin/invoices/i1/pay': [ok()],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Record payment of INV-000001' }));
    type('Bank reference', ' BANK-1 ');
    click('Record it');
    expect(await screen.findByText('No invoices.')).toBeTruthy();
    expect(calls.find((c) => c.path === 'POST /admin/invoices/i1/pay')?.body).toEqual({ reference: 'BANK-1' });
  });
});
