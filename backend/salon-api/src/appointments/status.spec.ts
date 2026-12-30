import { describe, expect, it } from 'vitest';
import { AppointmentStatus } from '../generated/prisma/enums.js';
import { ACTIONS, customerMayChange, isAllowed } from './status.js';

const start = new Date('2026-06-01T10:00:00Z');
const minutes = (count: number) => new Date(start.getTime() + count * 60_000);

describe('appointment actions', () => {
  // Written out in full, so that a change to the rules is always deliberate.
  it.each([
    ['PENDING', ['confirm', 'cancel', 'reschedule']],
    ['CONFIRMED', ['check-in', 'start', 'no-show', 'cancel', 'reschedule']],
    ['CHECKED_IN', ['start', 'cancel']],
    ['IN_PROGRESS', ['complete']],
    ['COMPLETED', []],
    ['CANCELLED', []],
    ['NO_SHOW', []],
  ] as const)('allows from %s', (status, expected) => {
    expect(ACTIONS.filter((a) => isAllowed(a, status, start, minutes(5)))).toEqual(expected);
  });

  it('refuses a no-show before the start, and an arrival on another day', () => {
    expect(isAllowed('no-show', 'CONFIRMED', start, minutes(-1))).toBe(false);
    expect(isAllowed('check-in', 'CONFIRMED', start, minutes(-60))).toBe(true);
    expect(isAllowed('check-in', 'CONFIRMED', start, minutes(-24 * 60))).toBe(false);
  });

  it('lets customers change a booking only before the notice period', () => {
    expect(customerMayChange('CONFIRMED', start, 120, minutes(-121))).toBe(true);
    expect(customerMayChange('CONFIRMED', start, 120, minutes(-120))).toBe(false);
    for (const status of Object.values(AppointmentStatus).filter((s) => s !== 'PENDING' && s !== 'CONFIRMED')) {
      expect(customerMayChange(status, start, 0, minutes(-9999))).toBe(false);
    }
  });
});
