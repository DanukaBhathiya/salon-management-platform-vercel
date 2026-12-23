export interface OpeningPeriod {
  weekday: number;
  opens: string;
  closes: string;
}

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
/** "24:00" means the end of the day. */
export const CLOSING_TIME_PATTERN = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

export const toMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number) as [number, number];
  return hours * 60 + minutes;
};

export const toTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Returns the first problem, or null. Periods that only touch are allowed. */
export function findOpeningHoursProblem(periods: OpeningPeriod[]): string | null {
  const sorted = periods
    .map((p) => ({ weekday: p.weekday, opens: toMinutes(p.opens), closes: toMinutes(p.closes) }))
    .sort((a, b) => a.weekday - b.weekday || a.opens - b.opens);
  for (const [index, period] of sorted.entries()) {
    if (period.closes <= period.opens) return 'Closing time must be after opening time';
    const next = sorted[index + 1];
    if (next?.weekday === period.weekday && next.opens < period.closes) return 'Opening hours on one day must not overlap';
  }
  return null;
}
