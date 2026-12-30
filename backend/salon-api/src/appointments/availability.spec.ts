import { describe, expect, it } from 'vitest';
import { candidateStarts, chooseLeastBusy, instantAt, intersect, isFree, merge, type Person } from './availability.js';

const HOUR = 3_600_000;
const length = { durationMs: HOUR, beforeMs: 0, afterMs: 0 };
const person = (change: Partial<Person> = {}): Person => ({
  id: 'a',
  windows: [{ from: 9 * HOUR, to: 17 * HOUR }],
  away: [],
  booked: [],
  ...change,
});

describe('isFree', () => {
  it('needs the whole service to fit inside working time', () => {
    expect(isFree(person(), 9 * HOUR, length)).toBe(true);
    expect(isFree(person(), 16 * HOUR, length)).toBe(true);
    expect(isFree(person(), 9 * HOUR - 1, length)).toBe(false);
    expect(isFree(person(), 16 * HOUR + 1, length)).toBe(false);
  });

  it.each(['away', 'booked'] as const)('allows touching but not overlapping time (%s)', (kind) => {
    const busy = person({ [kind]: [{ from: 12 * HOUR, to: 13 * HOUR }] });
    expect(isFree(busy, 11 * HOUR, length)).toBe(true);
    expect(isFree(busy, 13 * HOUR, length)).toBe(true);
    expect(isFree(busy, 11 * HOUR + 1, length)).toBe(false);
    expect(isFree(busy, 13 * HOUR - 1, length)).toBe(false);
  });

  it('keeps buffers clear of other bookings only', () => {
    const buffered = { durationMs: HOUR, beforeMs: HOUR / 2, afterMs: HOUR / 2 };
    const busy = person({ booked: [{ from: 12 * HOUR, to: 13 * HOUR }] });
    expect(isFree(busy, 9 * HOUR, buffered)).toBe(true);
    expect(isFree(busy, 11 * HOUR, buffered)).toBe(false);
    expect(isFree(busy, 10.5 * HOUR, buffered)).toBe(true);
    expect(isFree(person({ away: busy.booked }), 11 * HOUR, buffered)).toBe(true);
  });
});

describe('periods', () => {
  it('joins periods that touch and finds the shared part', () => {
    expect(merge([{ from: 5, to: 9 }, { from: 1, to: 5 }, { from: 11, to: 12 }])).toEqual([{ from: 1, to: 9 }, { from: 11, to: 12 }]);
    expect(intersect([{ from: 1, to: 9 }], [{ from: 0, to: 3 }, { from: 9, to: 12 }])).toEqual([{ from: 1, to: 3 }]);
  });
});

describe('dates and time zones', () => {
  it('turns local minutes into instants', () => {
    expect(new Date(instantAt('2026-01-31', 540, 'Asia/Colombo')).toISOString()).toBe('2026-01-31T03:30:00.000Z');
    expect(new Date(instantAt('2026-01-31', 1440, 'Asia/Colombo')).toISOString()).toBe('2026-01-31T18:30:00.000Z');
  });

  it('never offers a time that the clocks skip, and offers a repeated one once', () => {
    const spring = candidateStarts('2026-03-29', 'Europe/London', 30).map((s) => s.local.slice(11));
    expect(spring).toHaveLength(46);
    expect(spring).not.toContain('01:00');
    expect(spring).not.toContain('01:30');
    expect(candidateStarts('2026-10-25', 'Europe/London', 30)).toHaveLength(48);
  });
});

it('gives "any available" to the least busy person', () => {
  const busy = person({ id: 'a', booked: [{ from: 0, to: 1 }] });
  expect(chooseLeastBusy([busy, person({ id: 'c' }), person({ id: 'b' })])?.id).toBe('b');
  expect(chooseLeastBusy([])).toBeUndefined();
});
