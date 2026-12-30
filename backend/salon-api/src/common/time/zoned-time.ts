export const LOCAL_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** The wall-clock time in a zone, as "2026-01-31T09:00". */
export function toLocalTime(instant: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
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
