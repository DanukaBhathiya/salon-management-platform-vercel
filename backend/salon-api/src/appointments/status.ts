import type { AppointmentStatus } from '../generated/prisma/enums.js';

/** The only allowed changes. Everything else is refused. */
export const TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['CHECKED_IN', 'IN_PROGRESS', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

/** These hold the employee's time. The same list is in the database constraint. */
export const ACTIVE_STATUSES = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'] as const satisfies AppointmentStatus[];

export const ACTIONS = ['confirm', 'check-in', 'start', 'complete', 'no-show', 'cancel', 'reschedule'] as const;
export type AppointmentAction = (typeof ACTIONS)[number];
export type StatusAction = Exclude<AppointmentAction, 'reschedule'>;

export const TARGET: Record<StatusAction, AppointmentStatus> = {
  confirm: 'CONFIRMED',
  'check-in': 'CHECKED_IN',
  start: 'IN_PROGRESS',
  complete: 'COMPLETED',
  'no-show': 'NO_SHOW',
  cancel: 'CANCELLED',
};
/** What an employee may do with their own appointments. */
export const PROGRESS_ACTIONS = ['check-in', 'start', 'complete', 'no-show'] as const satisfies StatusAction[];

/** Guards against using the wrong day's appointment. */
const EARLY_ARRIVAL_MS = 12 * 3_600_000;

export function isAllowed(action: AppointmentAction, status: AppointmentStatus, startsAt: Date, now: Date): boolean {
  if (action === 'reschedule') return status === 'PENDING' || status === 'CONFIRMED';
  if (!TRANSITIONS[status].includes(TARGET[action])) return false;
  if (action === 'no-show') return now >= startsAt;
  if (action === 'check-in' || action === 'start') return now.getTime() >= startsAt.getTime() - EARLY_ARRIVAL_MS;
  return true;
}

/** Customers can change a booking until the salon's notice period begins. */
export const customerMayChange = (status: AppointmentStatus, startsAt: Date, noticeMinutes: number, now: Date): boolean =>
  isAllowed('reschedule', status, startsAt, now) && now.getTime() < startsAt.getTime() - noticeMinutes * 60_000;
