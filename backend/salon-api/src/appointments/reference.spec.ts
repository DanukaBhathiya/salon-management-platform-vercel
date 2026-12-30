import { expect, it } from 'vitest';
import { bookingToken, isBookingToken, newReference } from './reference.js';

it('makes references that are easy to read out and do not repeat', () => {
  const references = Array.from({ length: 1000 }, newReference);
  expect(references.every((r) => /^[A-HJ-NP-Z2-9]{10}$/.test(r))).toBe(true);
  expect(new Set(references).size).toBe(1000);
});

it('accepts a booking token for that booking and secret only', () => {
  const token = bookingToken('secret', 'one');
  expect(isBookingToken('secret', 'one', token)).toBe(true);
  expect(isBookingToken('secret', 'two', token)).toBe(false);
  expect(isBookingToken('other', 'one', token)).toBe(false);
  expect(isBookingToken('secret', 'one', '')).toBe(false);
});
