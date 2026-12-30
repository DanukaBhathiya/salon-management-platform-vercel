import type { Subscription } from '../manage/api';

const base = { description: null, currency: 'LKR', interval: 'MONTH' as const };
export const free = { ...base, id: 'free', name: 'Free', price: '0.00', trialDays: 0, branchLimit: 1, employeeLimit: 3, serviceLimit: 20, features: [], isDefault: true };
export const pro = { ...base, id: 'pro', name: 'Pro', price: '2500.00', trialDays: 14, branchLimit: 3, employeeLimit: null, serviceLimit: null, features: ['ADVANCED_REPORTS' as const], isDefault: false };
export const invoice = {
  id: 'i1',
  number: 'INV-000001',
  planName: 'Pro',
  interval: 'MONTH' as const,
  amount: '2500.00',
  currency: 'LKR',
  status: 'OPEN' as const,
  periodStart: null,
  periodEnd: null,
  createdAt: '2026-01-01T12:00:00.000Z',
};
export const subscription: Subscription = {
  state: 'ACTIVE',
  plan: free,
  chosenPlanName: 'Free',
  endsAt: null,
  graceEndsAt: null,
  trialAvailable: true,
  usage: { branches: 1, employees: 2, services: 5 },
  plans: [free, pro],
  openInvoice: null,
  paymentInstructions: 'Pay to account X',
};
