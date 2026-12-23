import { authorized, type TenantRole } from '../lib/api';

export type Status = 'ACTIVE' | 'INACTIVE';

export interface OpeningPeriod {
  weekday: number;
  opens: string;
  closes: string;
}
export interface BranchInput {
  name: string;
  address: string;
  city: string;
  phone: string;
  status: Status;
  openingHours: OpeningPeriod[];
}
export interface Branch extends Omit<BranchInput, 'phone'> {
  id: string;
  phone: string | null;
}
export interface Category {
  id: string;
  name: string;
}
export interface ServiceInput {
  name: string;
  description: string;
  categoryId: string;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  price: string;
  status: Status;
  isPublic: boolean;
  branchIds: string[];
}
export interface Service extends Omit<ServiceInput, 'description' | 'categoryId'> {
  id: string;
  description: string | null;
  category: Category | null;
  currency: string;
}
export type OnboardingStep = 'PROFILE' | 'CATEGORY' | 'BRANCH' | 'SERVICE';
export interface SalonInput {
  name: string;
  slug: string;
  description: string;
  phone: string;
  email: string;
  categories: string[];
}
export interface SalonProfile {
  name: string;
  slug: string;
  description: string | null;
  phone: string | null;
  email: string | null;
  categories: string[];
  publishedAt: string | null;
  onboarding: { step: OnboardingStep; done: boolean }[];
}
export interface PublicSalon {
  name: string;
  slug: string;
  description: string | null;
  phone: string | null;
  email: string | null;
  categories: string[];
  timezone: string;
  currency: string;
  branches: Pick<Branch, 'id' | 'name' | 'address' | 'city' | 'phone' | 'openingHours'>[];
  services: {
    id: string;
    name: string;
    description: string | null;
    category: string | null;
    durationMinutes: number;
    price: string;
    branchIds: string[];
  }[];
}
export interface Tenant {
  id: string;
  name: string;
  timezone: string;
  currency: string;
}
export interface PageOf<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export const createBusiness = (name: string) => authorized<Tenant>('/tenants', 'POST', { name });
export const fetchSalonCategories = () => authorized<{ code: string; name: string }[]>('/salon-categories', 'GET');

/** All calls for one business. The server checks membership and role on each. */
export function salonApi(tenantId: string) {
  const call = <T>(method: Parameters<typeof authorized>[1], path: string, body?: unknown) =>
    authorized<T>(path, method, body, tenantId);
  const save = <T>(path: string, id: string | undefined, body: unknown) =>
    id ? call<T>('PUT', `${path}/${id}`, body) : call<T>('POST', path, body);
  const branches = (page: number, pageSize = 20) =>
    call<PageOf<Branch>>('GET', `/branches?page=${page}&pageSize=${pageSize}`);

  return {
    tenant: () => call<Tenant>('GET', '/tenant'),
    updateTenant: (body: Pick<Tenant, 'timezone' | 'currency'>) => call<Tenant>('PATCH', '/tenant', body),
    profile: () => call<SalonProfile>('GET', '/salon/profile'),
    updateProfile: (body: SalonInput) => call<SalonProfile>('PUT', '/salon/profile', body),
    setPublished: (published: boolean) => call<SalonProfile>('POST', published ? '/salon/publish' : '/salon/unpublish'),
    preview: () => call<PublicSalon>('GET', '/salon/preview'),
    branches,
    allBranches: async () => {
      const items: Branch[] = [];
      for (let page = 1; ; page++) {
        const next = await branches(page, 100);
        items.push(...next.items);
        if (next.items.length === 0 || items.length >= next.total) return items;
      }
    },
    branch: (id: string) => call<Branch>('GET', `/branches/${id}`),
    saveBranch: (id: string | undefined, body: BranchInput) => save<Branch>('/branches', id, body),
    archiveBranch: (id: string) => call<null>('DELETE', `/branches/${id}`),
    services: (page: number) => call<PageOf<Service>>('GET', `/services?page=${page}&pageSize=20`),
    service: (id: string) => call<Service>('GET', `/services/${id}`),
    saveService: (id: string | undefined, body: ServiceInput) => save<Service>('/services', id, body),
    archiveService: (id: string) => call<null>('DELETE', `/services/${id}`),
    categories: () => call<Category[]>('GET', '/service-categories'),
    saveCategory: (id: string | undefined, name: string) => save<Category>('/service-categories', id, { name }),
    deleteCategory: (id: string) => call<null>('DELETE', `/service-categories/${id}`),
  };
}

/** Only decides which controls to show. The server enforces the same rules. */
export const canManage = (roles: TenantRole[], area: 'business' | 'services') =>
  roles.includes('SALON_OWNER') || (area === 'services' && roles.includes('SALON_MANAGER'));
