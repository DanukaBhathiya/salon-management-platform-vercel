import { formatMoney } from './manage/format';

export type PlanFeature = 'ADVANCED_REPORTS' | 'REMINDERS';
export type SubscriptionState = 'ACTIVE' | 'TRIAL' | 'GRACE' | 'ENDED';
export interface Plan {
  id: string;
  name: string;
  description: string | null;
  price: string;
  currency: string;
  interval: 'MONTH' | 'YEAR';
  trialDays: number;
  branchLimit: number | null;
  employeeLimit: number | null;
  serviceLimit: number | null;
  features: PlanFeature[];
  isDefault: boolean;
}
export interface Invoice {
  id: string;
  number: string;
  planName: string;
  interval: Plan['interval'];
  amount: string;
  currency: string;
  status: 'OPEN' | 'PAID' | 'VOID';
  periodStart: string | null;
  periodEnd: string | null;
  createdAt: string;
}
export interface Usage {
  branches: number;
  employees: number;
  services: number;
}

export const FEATURE_NAMES: Record<PlanFeature, string> = { ADVANCED_REPORTS: 'Reports', REMINDERS: 'Email reminders for customers' };
export const STATE_NAMES: Record<SubscriptionState, string> = { ACTIVE: 'Active', TRIAL: 'Free trial', GRACE: 'Payment due', ENDED: 'Ended' };
export const INVOICE_NAMES: Record<Invoice['status'], string> = { OPEN: 'Not paid', PAID: 'Paid', VOID: 'Cancelled' };

export const formatPrice = ({ price, currency, interval }: Pick<Plan, 'price' | 'currency' | 'interval'>) =>
  Number(price) === 0 ? 'Free' : `${formatMoney(price, currency)} a ${interval === 'YEAR' ? 'year' : 'month'}`;
const count = (limit: number | null, one: string, many: string) => (limit === null ? `Any number of ${many}` : `${limit} ${limit === 1 ? one : many}`);
export const planContents = (plan: Plan) => [
  count(plan.branchLimit, 'branch', 'branches'),
  count(plan.employeeLimit, 'staff member', 'staff members'),
  count(plan.serviceLimit, 'service', 'services'),
  ...plan.features.map((feature) => FEATURE_NAMES[feature]),
];
/** An instant, shown as a date where the reader is. */
export const formatInstant = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
