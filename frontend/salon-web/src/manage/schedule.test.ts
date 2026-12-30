import { describe, expect, it } from 'vitest';
import { addDays, findScheduleProblem, formatLeave } from './schedule';

const work = (starts: string, ends: string, breaks: { starts: string; ends: string }[] = [], weekday = 1) => ({
  branchId: 'b',
  weekday,
  starts,
  ends,
  breaks,
});

describe('schedules', () => {
  it('accepts touching periods, midnight and the same hours on different days', () => {
    expect(findScheduleProblem([work('13:00', '24:00'), work('09:00', '13:00'), work('09:00', '13:00', [], 2)])).toBeNull();
  });

  it.each([
    [[work('09:00', '')], /both times/],
    [[work('09:00', '17:00', [{ starts: '', ends: '10:00' }])], /both times/],
    [[work('17:00', '09:00')], /end after/],
    [[work('09:00', '13:00'), work('12:00', '15:00')], /must not overlap/],
    [[work('09:00', '13:00', [{ starts: '12:30', ends: '13:30' }])], /inside/],
  ])('explains problems (%#)', (hours, message) => {
    expect(findScheduleProblem(hours)).toMatch(message);
  });

  it('shows leave by its last day', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(formatLeave({ startsAt: '2027-03-01T00:00', endsAt: '2027-03-02T00:00' })).toBe('1 Mar 2027');
    expect(formatLeave({ startsAt: '2027-03-01T00:00', endsAt: '2027-03-06T00:00' })).toBe('1 Mar 2027 to 5 Mar 2027');
    expect(formatLeave({ startsAt: '2027-03-01T09:00', endsAt: '2027-03-01T12:00' })).toBe('1 Mar 2027, 09:00–12:00');
  });
});
