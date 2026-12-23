import { describe, expect, it } from 'vitest';
import { CLOSING_TIME_PATTERN, findOpeningHoursProblem, TIME_PATTERN, toMinutes, toTime } from './opening-hours.js';

const day = (weekday: number, opens: string, closes: string) => ({ weekday, opens, closes });

describe('opening hours', () => {
  it('converts times both ways', () => {
    for (const time of ['00:00', '09:05', '23:59', '24:00']) expect(toTime(toMinutes(time))).toBe(time);
  });

  it('accepts 24:00 only as a closing time', () => {
    expect(TIME_PATTERN.test('24:00')).toBe(false);
    expect(CLOSING_TIME_PATTERN.test('24:00')).toBe(true);
    expect(CLOSING_TIME_PATTERN.test('24:01')).toBe(false);
  });

  it('accepts split days, touching periods and the same hours on different days', () => {
    expect(findOpeningHoursProblem([day(1, '14:00', '18:00'), day(1, '09:00', '13:00'), day(2, '09:00', '13:00')])).toBeNull();
    expect(findOpeningHoursProblem([day(1, '09:00', '12:00'), day(1, '12:00', '15:00')])).toBeNull();
  });

  it('rejects overlaps, in any order, and periods that end before they start', () => {
    expect(findOpeningHoursProblem([day(1, '12:00', '18:00'), day(1, '09:00', '12:01')])).toMatch(/overlap/);
    expect(findOpeningHoursProblem([day(1, '18:00', '09:00')])).toMatch(/after/);
    expect(findOpeningHoursProblem([day(1, '09:00', '09:00')])).toMatch(/after/);
  });
});
