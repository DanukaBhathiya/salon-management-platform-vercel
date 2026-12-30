import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invoice, pro, subscription } from '../test/plans';
import { click, ok, start, user } from '../test/start';

const memberships = [{ tenantId: 't1', tenantName: 'Glow', tenantStatus: 'ACTIVE', roles: ['SALON_OWNER'] }];
const open = (...answers: object[]) =>
  start('/manage/t1/plan', {
    refresh: [ok({ accessToken: 'token', user: { ...user, memberships } })],
    'GET /subscription': answers.map((a) => ok({ ...subscription, ...a })),
    'GET /subscription/invoices?page=1&pageSize=20': [ok({ items: [], page: 1, pageSize: 20, total: 0 })],
    'POST /subscription/trial': [ok()],
    'POST /subscription/upgrade': [ok()],
  });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows use against the limits, and starts the free trial', async () => {
  const { calls } = open({}, { state: 'TRIAL', plan: pro, chosenPlanName: 'Pro', endsAt: '2026-01-15T12:00:00.000Z', trialAvailable: false });
  expect(await screen.findByText('2 of 3')).toBeTruthy();
  click('Try Pro free for 14 days');
  expect(await screen.findByText(/free trial of Pro ends on 15 January 2026/)).toBeTruthy();
  expect(calls.find((c) => c.path === 'POST /subscription/trial')?.body).toEqual({ planId: 'pro' });
  expect(screen.getByRole('button', { name: 'Order Pro' })).toBeTruthy();
});

it('orders a plan and says how to pay', async () => {
  open({ trialAvailable: false }, { trialAvailable: false, openInvoice: invoice });
  await screen.findByText('2 of 3');
  click('Order Pro');
  expect(await screen.findByText('Pay to account X')).toBeTruthy();
  expect(screen.getByText(/Ordered. Pay the invoice above/)).toBeTruthy();
});

it('explains an ended plan, and offers no order while payment is not possible', async () => {
  open({ state: 'ENDED', chosenPlanName: 'Pro', endsAt: '2026-01-15T12:00:00.000Z', trialAvailable: false, paymentInstructions: null });
  expect(await screen.findByText(/Pro ended on 15 January 2026.*Nothing was deleted/)).toBeTruthy();
  expect(screen.getByText('This plan cannot be ordered at the moment.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Switch to Free' })).toBeTruthy();
});
