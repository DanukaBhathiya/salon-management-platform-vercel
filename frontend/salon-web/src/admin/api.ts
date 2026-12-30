import type { Invoice, Plan, SubscriptionState, Usage } from '../billing';
import { authorized } from '../lib/api';
import type { PageOf } from '../manage/api';

export type TenantStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
export interface AdminTenant {
  id: string;
  name: string;
  status: TenantStatus;
  planName: string;
  subscriptionState: SubscriptionState;
  endsAt: string | null;
  createdAt: string;
}
export interface AdminTenantDetails extends AdminTenant {
  planId: string;
  timezone: string;
  owners: { fullName: string; email: string }[];
  usage: Usage;
  recentAppointments: number;
  invoices: Invoice[];
}
export interface PlanInput extends Omit<Plan, 'id' | 'isDefault' | 'description'> {
  description: string;
  isActive: boolean;
  sortOrder: number;
}
export interface AdminPlan extends Omit<PlanInput, 'description'> {
  id: string;
  description: string | null;
  isDefault: boolean;
  businesses: number;
}
export interface AdminInvoice extends Invoice {
  tenantId: string;
  tenantName: string;
  reference: string | null;
  paidAt: string | null;
}
export interface Settings {
  graceDays: number;
  paymentInstructions: string | null;
}
export interface PlatformFigures {
  active: number;
  suspended: number;
  deactivated: number;
  newBusinesses: number;
  appointments: number;
  openInvoices: number;
  received: { currency: string; amount: string }[];
  plans: { name: string; businesses: number }[];
}
export interface AdminAuditEntry {
  id: string;
  action: string;
  actorName: string | null;
  tenantName: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

const query = (values: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(values).flatMap(([key, value]) => (value === '' ? [] : [[key, String(value)]])));
const get = <T>(path: string) => authorized<T>(`/admin${path}`, 'GET');

/** The server checks the Super Admin role on every call. */
export const adminApi = {
  figures: () => get<PlatformFigures>('/dashboard'),
  tenants: (q: string, status: string, page: number) => get<PageOf<AdminTenant>>(`/tenants?${query({ q, status, page })}`),
  ending: (page: number) => get<PageOf<AdminTenant>>(`/subscriptions?${query({ page })}`),
  tenant: (id: string) => get<AdminTenantDetails>(`/tenants/${id}`),
  setStatus: (id: string, action: 'activate' | 'suspend' | 'deactivate', reason: string) =>
    authorized<AdminTenantDetails>(`/admin/tenants/${id}/${action}`, 'POST', { reason }),
  setSubscription: (id: string, body: { planId: string; lastDay: string | null; reason: string }) =>
    authorized<AdminTenantDetails>(`/admin/tenants/${id}/subscription`, 'PUT', body),
  plans: () => get<AdminPlan[]>('/plans'),
  savePlan: (id: string | undefined, body: PlanInput) =>
    id ? authorized<AdminPlan>(`/admin/plans/${id}`, 'PUT', body) : authorized<AdminPlan>('/admin/plans', 'POST', body),
  invoices: (status: string, page: number) => get<PageOf<AdminInvoice>>(`/payments?${query({ status, page })}`),
  pay: (id: string, reference: string) => authorized<AdminInvoice>(`/admin/invoices/${id}/pay`, 'POST', { reference }),
  voidInvoice: (id: string, reason: string) => authorized<AdminInvoice>(`/admin/invoices/${id}/void`, 'POST', { reason }),
  settings: () => get<Settings>('/settings'),
  saveSettings: (body: Settings) => authorized<Settings>('/admin/settings', 'PUT', body),
  auditLogs: (tenantId: string, page: number) => get<PageOf<AdminAuditEntry>>(`/audit-logs?${query({ tenantId, page })}`),
};
