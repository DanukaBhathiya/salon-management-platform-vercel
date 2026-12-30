import type { Status } from './api';

export const STATUS_NAMES: Record<Status, string> = {
  PENDING: 'Waiting for confirmation',
  CONFIRMED: 'Confirmed',
  CHECKED_IN: 'Arrived',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'Did not arrive',
};

const asUtc = (local: string) => new Date(`${local.length === 10 ? `${local}T00:00` : local}:00Z`);

/** The API gives times as they read on the salon's clock, so they are never converted here. */
export const formatDate = (local: string) =>
  asUtc(local).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const timeOf = (local: string) => local.slice(11, 16);
export const formatWhen = (local: string) => `${formatDate(local)}, ${timeOf(local)}`;

export const todayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(new Date());
