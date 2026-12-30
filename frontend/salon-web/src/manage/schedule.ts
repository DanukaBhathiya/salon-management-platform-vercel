import type { LeaveInput, Period, WorkingPeriod } from './api';

const TIME = /^\d\d:\d\d$/;

function overlaps(periods: Period[]): boolean {
  const sorted = [...periods].sort((a, b) => a.starts.localeCompare(b.starts));
  return sorted.some((p, i) => i > 0 && p.starts < sorted[i - 1]!.ends);
}

/** The same rules as the server, for a quick answer. */
export function findScheduleProblem(hours: WorkingPeriod[]): string | null {
  const all = hours.flatMap((p) => [p, ...p.breaks]);
  if (all.some((p) => !TIME.test(p.starts) || !TIME.test(p.ends))) return 'Enter both times for every period';
  if (all.some((p) => p.ends <= p.starts)) return 'Every period must end after it starts';
  for (let weekday = 1; weekday <= 7; weekday++) {
    if (overlaps(hours.filter((p) => p.weekday === weekday))) return 'Working hours on one day must not overlap, even at different branches';
  }
  if (hours.some((p) => overlaps(p.breaks))) return 'Breaks must not overlap';
  if (hours.some((p) => p.breaks.some((b) => b.starts < p.starts || b.ends > p.ends))) return 'Breaks must be inside working hours';
  return null;
}

export const addDays = (date: string, days: number): string => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

/** 1 is Monday. */
export const isoWeekday = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

/** Whole days show the last day of leave, not the day after it. */
export function formatLeave({ startsAt, endsAt }: Pick<LeaveInput, 'startsAt' | 'endsAt'>): string {
  const [from, fromTime] = startsAt.split('T') as [string, string];
  const [to, toTime] = endsAt.split('T') as [string, string];
  if (fromTime === '00:00' && toTime === '00:00') {
    const last = addDays(to, -1);
    return from === last ? formatDate(from) : `${formatDate(from)} to ${formatDate(last)}`;
  }
  return from === to ? `${formatDate(from)}, ${fromTime}–${toTime}` : `${formatDate(from)}, ${fromTime} to ${formatDate(to)}, ${toTime}`;
}
