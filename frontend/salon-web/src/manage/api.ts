import { authorized, sendFile, type TenantRole } from '../lib/api';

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
export type OnboardingStep = 'PROFILE' | 'CATEGORY' | 'BRANCH' | 'SERVICE' | 'STAFF';
export interface Image {
  id: string;
  url: string;
}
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
  logo: Image | null;
  gallery: Image[];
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
  staff: {
    id: string;
    name: string;
    jobTitle: string | null;
    photoUrl: string | null;
    branchIds: string[];
    serviceIds: string[];
  }[];
  logoUrl: string | null;
  galleryUrls: string[];
}
export interface EmployeeInput {
  fullName: string;
  jobTitle: string;
  phone: string;
  status: Status;
  isPublic: boolean;
  branchIds: string[];
  serviceIds: string[];
}
export interface Employee extends Omit<EmployeeInput, 'jobTitle' | 'phone'> {
  id: string;
  jobTitle: string | null;
  phone: string | null;
  photo: Image | null;
  account: { email: string; roles: TenantRole[] } | null;
}
export interface Period {
  starts: string;
  ends: string;
}
export interface WorkingPeriod extends Period {
  branchId: string;
  weekday: number;
  breaks: Period[];
}
/** Times are in the business's time zone, such as 2026-01-31T09:00. The end is not included. */
export interface LeaveInput {
  startsAt: string;
  endsAt: string;
  reason: string;
}
export interface Schedule {
  fullName: string;
  timezone: string;
  workingHours: WorkingPeriod[];
  leave: (Omit<LeaveInput, 'reason'> & { id: string; reason: string | null })[];
}
export interface BranchAccess {
  allBranches: boolean;
  branchIds: string[];
}
export interface Member extends BranchAccess {
  id: string;
  fullName: string;
  email: string;
  roles: TenantRole[];
}
export interface InvitationInput extends BranchAccess {
  email: string;
  role: 'SALON_MANAGER' | 'EMPLOYEE';
  employeeId: string | null;
}
export interface Invitation extends InvitationInput {
  id: string;
  expiresAt: string;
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

export const acceptInvitation = (token: string) => authorized<{ tenantId: string }>('/invitations/accept', 'POST', { token });

export const ROLE_NAMES: Record<TenantRole, string> = {
  SALON_OWNER: 'Owner',
  SALON_MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

/** Loads every page, for lists to choose from. */
async function everything<T>(load: (page: number, pageSize: number) => Promise<PageOf<T>>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const next = await load(page, 100);
    items.push(...next.items);
    if (next.items.length === 0 || items.length >= next.total) return items;
  }
}

/** All calls for one business. The server checks membership and role on each. */
export function salonApi(tenantId: string) {
  const call = <T>(method: Parameters<typeof authorized>[1], path: string, body?: unknown) =>
    authorized<T>(path, method, body, tenantId);
  const save = <T>(path: string, id: string | undefined, body: unknown) =>
    id ? call<T>('PUT', `${path}/${id}`, body) : call<T>('POST', path, body);
  const list =
    <T>(path: string) =>
    (page: number, pageSize = 20) =>
      call<PageOf<T>>('GET', `${path}?page=${page}&pageSize=${pageSize}`);
  const branches = list<Branch>('/branches');
  const services = list<Service>('/services');
  /** The file goes straight to storage. The server then checks it and publishes a clean copy. */
  const upload = async (path: string, file: File, details: object = {}) => {
    const { id, uploadUrl } = await call<{ id: string; uploadUrl: string }>('POST', path, {
      ...details,
      contentType: file.type,
      sizeBytes: file.size,
    });
    await sendFile(uploadUrl, file);
    return call<Image>('POST', `${path}/${id}/complete`);
  };

  return {
    tenant: () => call<Tenant>('GET', '/tenant'),
    updateTenant: (body: Pick<Tenant, 'timezone' | 'currency'>) => call<Tenant>('PATCH', '/tenant', body),
    profile: () => call<SalonProfile>('GET', '/salon/profile'),
    updateProfile: (body: SalonInput) => call<SalonProfile>('PUT', '/salon/profile', body),
    setPublished: (published: boolean) => call<SalonProfile>('POST', published ? '/salon/publish' : '/salon/unpublish'),
    preview: () => call<PublicSalon>('GET', '/salon/preview'),
    branches,
    allBranches: () => everything(branches),
    branch: (id: string) => call<Branch>('GET', `/branches/${id}`),
    saveBranch: (id: string | undefined, body: BranchInput) => save<Branch>('/branches', id, body),
    archiveBranch: (id: string) => call<null>('DELETE', `/branches/${id}`),
    services,
    allServices: () => everything(services),
    service: (id: string) => call<Service>('GET', `/services/${id}`),
    saveService: (id: string | undefined, body: ServiceInput) => save<Service>('/services', id, body),
    archiveService: (id: string) => call<null>('DELETE', `/services/${id}`),
    categories: () => call<Category[]>('GET', '/service-categories'),
    saveCategory: (id: string | undefined, name: string) => save<Category>('/service-categories', id, { name }),
    deleteCategory: (id: string) => call<null>('DELETE', `/service-categories/${id}`),
    employees: list<Employee>('/employees'),
    employee: (id: string) => call<Employee>('GET', `/employees/${id}`),
    saveEmployee: (id: string | undefined, body: EmployeeInput) => save<Employee>('/employees', id, body),
    archiveEmployee: (id: string) => call<null>('DELETE', `/employees/${id}`),
    schedule: (id: string) => call<Schedule>('GET', `/employees/${id}/schedule`),
    mySchedule: () => call<Schedule>('GET', '/my-schedule'),
    saveSchedule: (id: string, workingHours: WorkingPeriod[]) =>
      call<Schedule>('PUT', `/employees/${id}/schedule`, { workingHours }),
    addLeave: (id: string, body: LeaveInput) => call<Schedule>('POST', `/employees/${id}/leave`, body),
    removeLeave: (id: string, leaveId: string) => call<Schedule>('DELETE', `/employees/${id}/leave/${leaveId}`),
    uploadPhoto: (id: string, file: File) => upload(`/employees/${id}/photo`, file),
    deletePhoto: (id: string, fileId: string) => call<null>('DELETE', `/employees/${id}/photo/${fileId}`),
    uploadSalonImage: (kind: 'LOGO' | 'GALLERY', file: File) => upload('/salon/images', file, { kind }),
    deleteSalonImage: (id: string) => call<null>('DELETE', `/salon/images/${id}`),
    members: list<Member>('/members'),
    saveMember: (id: string, body: BranchAccess & { roles: TenantRole[] }) => call<Member>('PUT', `/members/${id}/roles`, body),
    removeMember: (id: string) => call<null>('DELETE', `/members/${id}`),
    invitations: () => call<Invitation[]>('GET', '/invitations'),
    invite: (body: InvitationInput) => call<Invitation>('POST', '/invitations', body),
    resendInvitation: (id: string) => call<Invitation>('POST', `/invitations/${id}/resend`),
    cancelInvitation: (id: string) => call<null>('DELETE', `/invitations/${id}`),
  };
}

/** Only decides which controls to show. The server enforces the same rules. */
export const canManage = (roles: TenantRole[], area: 'business' | 'services' | 'staff') =>
  roles.includes('SALON_OWNER') || (area !== 'business' && roles.includes('SALON_MANAGER'));
