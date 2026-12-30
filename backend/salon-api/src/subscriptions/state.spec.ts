import { describe, expect, it } from 'vitest';
import { addPeriod, stateOf } from './state.js';

const at = (iso: string) => new Date(`${iso}Z`);
const endsAt = at('2026-03-10T00:00:00');

describe('stateOf', () => {
  const paid = { isTrial: false, endsAt };
  it('goes from active through grace to ended', () => {
    expect(stateOf({ isTrial: false, endsAt: null }, 7)).toBe('ACTIVE');
    expect(stateOf(paid, 7, at('2026-03-09T23:59:59'))).toBe('ACTIVE');
    expect(stateOf(paid, 7, endsAt)).toBe('GRACE');
    expect(stateOf(paid, 7, at('2026-03-16T23:59:59'))).toBe('GRACE');
    expect(stateOf(paid, 7, at('2026-03-17T00:00:00'))).toBe('ENDED');
    expect(stateOf(paid, 0, endsAt)).toBe('ENDED');
  });
  it('gives a trial no grace', () => {
    expect(stateOf({ isTrial: true, endsAt }, 7, at('2026-03-09T00:00:00'))).toBe('TRIAL');
    expect(stateOf({ isTrial: true, endsAt }, 7, endsAt)).toBe('ENDED');
  });
});

describe('addPeriod', () => {
  it.each([
    ['2026-01-15T08:30:00', 'MONTH', '2026-02-15T08:30:00'],
    ['2026-01-31T08:30:00', 'MONTH', '2026-02-28T08:30:00'],
    ['2026-12-31T00:00:00', 'MONTH', '2027-01-31T00:00:00'],
    ['2028-02-29T00:00:00', 'YEAR', '2029-02-28T00:00:00'],
  ] as const)('%s + %s', (from, interval, to) => {
    expect(addPeriod(at(from), interval)).toEqual(at(to));
  });
});
