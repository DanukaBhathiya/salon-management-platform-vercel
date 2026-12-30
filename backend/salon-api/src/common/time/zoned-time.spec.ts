import { describe, expect, it } from 'vitest';
import { toInstant, toLocalTime } from './zoned-time.js';

describe('zoned time', () => {
  it.each([
    ['2026-01-31T09:00', 'Asia/Colombo', '2026-01-31T03:30:00.000Z'],
    ['2026-01-01T00:00', 'Asia/Colombo', '2025-12-31T18:30:00.000Z'],
    ['2026-07-01T00:00', 'Europe/London', '2026-06-30T23:00:00.000Z'],
    ['2026-03-29T00:30', 'Europe/London', '2026-03-29T00:30:00.000Z'],
    ['2026-03-29T02:30', 'Europe/London', '2026-03-29T01:30:00.000Z'],
    ['2026-03-08T03:30', 'America/New_York', '2026-03-08T07:30:00.000Z'],
    ['2026-11-01T12:00', 'America/New_York', '2026-11-01T17:00:00.000Z'],
  ])('converts %s in %s both ways', (local, zone, instant) => {
    expect(toInstant(local, zone)?.toISOString()).toBe(instant);
    expect(toLocalTime(new Date(instant), zone)).toBe(local);
  });

  it.each(['2026-02-30T09:00', '2026-13-01T09:00', '2026-01-01T24:00', '2026-01-01T09:60'])('rejects %s', (local) => {
    expect(toInstant(local, 'Asia/Colombo')).toBeNull();
  });
});
