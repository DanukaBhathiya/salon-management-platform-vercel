import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

// Without letters and digits that are easily confused.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const newReference = (): string => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** Gives access to one booking. Computed when needed, so it is never stored. */
export const bookingToken = (secret: string, appointmentId: string): string =>
  createHmac('sha256', secret).update(`booking:${appointmentId}`).digest('base64url');

export function isBookingToken(secret: string, appointmentId: string, presented: string): boolean {
  const expected = Buffer.from(bookingToken(secret, appointmentId));
  const actual = Buffer.from(presented);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
