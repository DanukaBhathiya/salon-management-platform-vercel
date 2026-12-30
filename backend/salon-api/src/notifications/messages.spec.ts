import { describe, expect, it } from 'vitest';
import type { AppointmentStatus, NotificationEvent } from '../generated/prisma/enums.js';
import { isStillTrue, write } from './messages.js';

const now = new Date('2026-01-31T08:00:00Z');
const startsAt = new Date('2026-01-31T09:00:00Z');
const check = (event: NotificationEvent, status: AppointmentStatus, about = startsAt, at = now) =>
  isStillTrue(event, { appointmentStartsAt: about }, { startsAt, status }, at);

describe('isStillTrue', () => {
  it('reminds only about a confirmed appointment at the same time', () => {
    expect(check('REMINDER', 'CONFIRMED')).toBe(true);
    for (const status of ['PENDING', 'CANCELLED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW'] as const) expect(check('REMINDER', status)).toBe(false);
    expect(check('REMINDER', 'CONFIRMED', new Date('2026-01-31T10:00:00Z'))).toBe(false);
  });
  it('says nothing after the appointment has started, except that it was cancelled', () => {
    expect(check('REMINDER', 'CONFIRMED', startsAt, startsAt)).toBe(false);
    expect(check('BOOKED', 'CONFIRMED', startsAt, startsAt)).toBe(false);
    expect(check('CANCELLED', 'CANCELLED', startsAt, startsAt)).toBe(true);
  });
  it('does not confirm a booking that was cancelled meanwhile', () => {
    expect(check('BOOKED', 'CANCELLED')).toBe(false);
    expect(check('CANCELLED', 'CONFIRMED')).toBe(false);
  });
});

describe('write', () => {
  const facts = { salon: 'Glow', phone: null, address: '1 Main Street, Colombo', when: 'Saturday', services: 'Haircut', reference: 'ABC', link: 'https://x.test/b' };
  it('does not call a waiting booking confirmed', () => {
    const { subject, text } = write('BOOKED', { ...facts, status: 'PENDING' });
    expect(subject).toBe('We have your booking request: Glow');
    expect(`${subject}${text}`).not.toMatch(/is confirmed/);
    expect(write('BOOKED', { ...facts, status: 'CONFIRMED' }).subject).toBe('Your appointment is confirmed: Glow');
  });
});
