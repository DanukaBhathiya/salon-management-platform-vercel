export const LOCAL_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

// Creating a formatter is slow, and availability needs hundreds of conversions.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The wall-clock time in a zone, as "2026-01-31T09:00". */
export function toLocalTime(instant: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    formatterFor(timeZone)
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Null when the date does not exist, such as 30 February. */
export function toInstant(local: string, timeZone: string): Date | null {
  const wall = new Date(`${local}:00.000Z`);
  if (Number.isNaN(wall.getTime()) || !wall.toISOString().startsWith(local)) return null;
  const offset = (at: number) => Date.parse(`${toLocalTime(new Date(at), timeZone)}:00.000Z`) - at;
  // The second step corrects the guess when the clocks change close to this time.
  const guess = wall.getTime() - offset(wall.getTime());
  return new Date(wall.getTime() - offset(guess));
}

export const LOCAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Works on calendar dates only, so no time zone is involved. */
export const addDays = (date: string, days: number): string => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

/** ISO weekday: 1 is Monday, 7 is Sunday. */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00.000Z`).getUTCDay() || 7;

/** The first instant of a date in a zone. Null when the date does not exist. */
export const startOfDate = (date: string, timeZone: string): Date | null => toInstant(`${date}T00:00`, timeZone);
