import { authorized, send } from '../lib/api';
import type { Branch, PageOf } from '../manage/api';

export interface PublicSalon {
  name: string;
  slug: string;
  description: string | null;
  phone: string | null;
  email: string | null;
  categories: string[];
  timezone: string;
  currency: string;
  booking: { maxAdvanceDays: number; changeNoticeMinutes: number; autoConfirm: boolean };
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

export type Status = 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
export interface SalonCard {
  name: string;
  slug: string;
  description: string | null;
  categories: string[];
  cities: string[];
  logoUrl: string | null;
}
/** Start times in the salon's time zone, such as 2026-01-31T09:00. */
export interface Availability {
  date: string;
  timezone: string;
  slots: string[];
}
export interface BookingItem {
  name: string;
  durationMinutes: number;
  price: string;
}
export interface Booking {
  id: string;
  reference: string;
  status: Status;
  salon: { name: string; slug: string | null; phone: string | null };
  branch: { name: string; address: string; city: string; phone: string | null };
  staffName: string | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  items: BookingItem[];
  totalPrice: string;
  currency: string;
  note: string | null;
  canChange: boolean;
  changeUntil: string;
}
export interface BookingInput {
  salonSlug: string;
  branchId: string;
  serviceIds: string[];
  employeeId: string | null;
  startsAt: string;
  requestId: string;
  fullName: string;
  phone: string;
  email: string;
  note: string;
  sendReminder: boolean;
}
export interface CustomerProfile {
  fullName: string;
  phone: string | null;
}

export const searchSalons = (query: URLSearchParams) => send<PageOf<SalonCard>>(`/public/salons?${query}`, 'GET');
export const fetchCategories = () => send<{ code: string; name: string }[]>('/salon-categories', 'GET');
export const fetchSalon = (slug: string) => send<PublicSalon>(`/public/salons/${encodeURIComponent(slug)}`, 'GET');
export const fetchSlots = (slug: string, query: URLSearchParams) =>
  send<Availability>(`/public/salons/${encodeURIComponent(slug)}/availability?${query}`, 'GET');
export const createBooking = (body: BookingInput, signedIn: boolean) =>
  (signedIn ? authorized : send)<Booking & { token: string }>('/public/appointments', 'POST', body);

export const fetchCustomerProfile = () => authorized<CustomerProfile>('/customers/me', 'GET');
export const saveCustomerProfile = (body: { fullName: string; phone: string }) => authorized<CustomerProfile>('/customers/me', 'PUT', body);
export const fetchMyBookings = (when: 'upcoming' | 'past', page: number) =>
  authorized<PageOf<Booking>>(`/customers/me/appointments?when=${when}&page=${page}`, 'GET');

/** One booking, opened either from the account or with the secret from its link. */
export type BookingKey = { id: string } | { reference: string; token: string };
export function bookingApi(key: BookingKey) {
  const call = <T>(method: 'GET' | 'POST', action: string, body?: unknown) =>
    'id' in key
      ? authorized<T>(`/customers/me/appointments/${key.id}${action}`, method, body)
      : send<T>(`/public/appointments/${encodeURIComponent(key.reference)}${action}`, method, body, undefined, { 'X-Booking-Token': key.token });
  return {
    get: () => call<Booking>('GET', ''),
    slots: (date: string) => call<Availability>('GET', `/availability?date=${date}`),
    cancel: () => call<Booking>('POST', '/cancel', {}),
    reschedule: (startsAt: string) => call<Booking>('POST', '/reschedule', { startsAt }),
  };
}
