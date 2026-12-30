import { toMinutes } from '../branches/opening-hours.js';

export interface Period {
  starts: string;
  ends: string;
}
export interface WorkingPeriod extends Period {
  weekday: number;
  breaks: Period[];
}

const minutes = <T extends Period>(period: T) => ({ from: toMinutes(period.starts), to: toMinutes(period.ends) });
type Range = ReturnType<typeof minutes>;

function findProblem(ranges: Range[], what: string): string | null {
  const sorted = [...ranges].sort((a, b) => a.from - b.from);
  for (const [index, range] of sorted.entries()) {
    if (range.to <= range.from) return `${what} must end after they start`;
    const next = sorted[index + 1];
    if (next && next.from < range.to) return `${what} on one day must not overlap`;
  }
  return null;
}

/** Overlaps are checked across all branches: a person can only be in one place. */
export function findWorkingHoursProblem(periods: WorkingPeriod[]): string | null {
  for (let weekday = 1; weekday <= 7; weekday++) {
    const day = periods.filter((p) => p.weekday === weekday);
    const problem = findProblem(day.map(minutes), 'Working hours');
    if (problem) return problem;
    for (const period of day) {
      const work = minutes(period);
      const breaks = period.breaks.map(minutes);
      const breakProblem = findProblem(breaks, 'Breaks');
      if (breakProblem) return breakProblem;
      if (breaks.some((b) => b.from < work.from || b.to > work.to)) return 'Breaks must be inside working hours';
    }
  }
  return null;
}
