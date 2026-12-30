import type { AppointmentStatus, NotificationEvent } from '../generated/prisma/enums.js';

export interface MessageFacts {
  salon: string;
  phone: string | null;
  address: string;
  /** Such as "Friday 1 January 2027, 10:00". */
  when: string;
  services: string;
  reference: string;
  status: AppointmentStatus;
  link: string;
}

/** Whether the message is still true at the moment of sending. */
export function isStillTrue(
  event: NotificationEvent,
  message: { appointmentStartsAt: Date },
  appointment: { startsAt: Date; status: AppointmentStatus },
  now: Date,
): boolean {
  if (event === 'CANCELLED') return appointment.status === 'CANCELLED';
  // A later message covers a later change.
  if (appointment.startsAt.getTime() !== message.appointmentStartsAt.getTime() || appointment.startsAt <= now) return false;
  if (event === 'REMINDER' || event === 'CONFIRMED') return appointment.status === 'CONFIRMED';
  return appointment.status === 'CONFIRMED' || appointment.status === 'PENDING';
}

const TITLES: Record<NotificationEvent, string> = {
  BOOKED: 'Your appointment is confirmed',
  CONFIRMED: 'Your appointment is confirmed',
  RESCHEDULED: 'Your appointment has moved',
  CANCELLED: 'Your appointment is cancelled',
  REMINDER: 'Reminder of your appointment',
};

export function write(event: NotificationEvent, facts: MessageFacts): { subject: string; text: string } {
  const waiting = facts.status === 'PENDING';
  const title = waiting && event === 'BOOKED' ? 'We have your booking request' : TITLES[event];
  const lines = [
    `${title}.`,
    ...(waiting ? ['The salon will confirm it. We will email you when it does.'] : []),
    '',
    facts.salon,
    facts.address,
    facts.when,
    facts.services,
    `Reference: ${facts.reference}`,
    '',
    event === 'CANCELLED' ? 'See the booking, or book again:' : 'See, move or cancel the booking:',
    facts.link,
    '',
    ...(facts.phone ? [`Questions? Call the salon on ${facts.phone}.`] : []),
    'If you did not make this booking, you can ignore this email or cancel the booking.',
  ];
  return { subject: `${title}: ${facts.salon}`, text: lines.join('\n') };
}
