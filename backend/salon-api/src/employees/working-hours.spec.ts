import { describe, expect, it } from 'vitest';
import { findWorkingHoursProblem, type Period } from './working-hours.js';

const work = (weekday: number, starts: string, ends: string, breaks: Period[] = []) => ({ weekday, starts, ends, breaks });

describe('findWorkingHoursProblem', () => {
  it('accepts split days, touching periods and breaks inside them', () => {
    expect(
      findWorkingHoursProblem([
        work(1, '13:00', '18:00', [{ starts: '15:00', ends: '15:15' }]),
        work(1, '09:00', '13:00', [{ starts: '09:00', ends: '09:15' }]),
        work(2, '09:00', '24:00'),
      ]),
    ).toBeNull();
  });

  it.each([
    [[work(1, '09:00', '13:00'), work(1, '12:59', '18:00')], /Working hours on one day must not overlap/],
    [[work(1, '18:00', '09:00')], /Working hours must end after/],
    [[work(1, '09:00', '18:00', [{ starts: '08:00', ends: '09:30' }])], /inside working hours/],
    [[work(1, '09:00', '18:00', [{ starts: '17:30', ends: '18:30' }])], /inside working hours/],
    [[work(1, '09:00', '18:00', [{ starts: '13:00', ends: '13:00' }])], /Breaks must end after/],
    [
      [work(1, '09:00', '18:00', [{ starts: '13:00', ends: '14:00' }, { starts: '13:30', ends: '14:30' }])],
      /Breaks on one day must not overlap/,
    ],
  ])('rejects invalid periods (%#)', (periods, message) => {
    expect(findWorkingHoursProblem(periods)).toMatch(message);
  });
});
