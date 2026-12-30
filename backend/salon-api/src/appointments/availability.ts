import { addDays, toInstant, toLocalTime } from '../common/time/zoned-time.js';
import { toTime } from '../branches/opening-hours.js';

/** Milliseconds since the epoch. The end is not included. */
export interface Range {
  from: number;
  to: number;
}
export interface MinuteRange {
  from: number;
  to: number;
}

/** How long a booking takes, and the buffer time to keep free around it. */
export interface Length {
  durationMs: number;
  beforeMs: number;
  afterMs: number;
}

export interface Person {
  id: string;
  /** Working time while the branch is open. */
  windows: Range[];
  /** Breaks and leave. */
  away: Range[];
  /** Other bookings, including their buffers. */
  booked: Range[];
}

const overlaps = (a: Range, b: Range): boolean => a.from < b.to && b.from < a.to;

/** The date must exist. Minute 1440 is the start of the next day. */
export function instantAt(date: string, minutes: number, timeZone: string): number {
  const local = minutes === 1440 ? `${addDays(date, 1)}T00:00` : `${date}T${toTime(minutes)}`;
  const instant = toInstant(local, timeZone);
  if (!instant) throw new Error(`Invalid local time: ${local}`);
  return instant.getTime();
}

/** Joins periods that touch, so that an appointment can continue from one into the next. */
export function merge(ranges: MinuteRange[]): MinuteRange[] {
  const merged: MinuteRange[] = [];
  for (const range of [...ranges].sort((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to);
    else merged.push({ ...range });
  }
  return merged;
}

export const intersect = (a: MinuteRange[], b: MinuteRange[]): MinuteRange[] =>
  a.flatMap((x) => b.map((y) => ({ from: Math.max(x.from, y.from), to: Math.min(x.to, y.to) }))).filter((r) => r.from < r.to);

export const toRanges = (periods: MinuteRange[], date: string, timeZone: string): Range[] =>
  periods.map((p) => ({ from: instantAt(date, p.from, timeZone), to: instantAt(date, p.to, timeZone) }));

/** Start times to offer on a date. Times skipped when the clocks go forward are left out. */
export function candidateStarts(date: string, timeZone: string, stepMinutes: number): { local: string; at: number }[] {
  const starts: { local: string; at: number }[] = [];
  for (let minutes = 0; minutes < 1440; minutes += stepMinutes) {
    const local = `${date}T${toTime(minutes)}`;
    const at = instantAt(date, minutes, timeZone);
    if (toLocalTime(new Date(at), timeZone) === local) starts.push({ local, at });
  }
  return starts;
}

/**
 * The service itself must fit inside working time and avoid breaks and leave.
 * Buffers only need to keep clear of other bookings, so the first appointment
 * can start at opening time.
 */
export function isFree(person: Person, start: number, { durationMs, beforeMs, afterMs }: Length): boolean {
  const service = { from: start, to: start + durationMs };
  const blocked = { from: service.from - beforeMs, to: service.to + afterMs };
  return (
    person.windows.some((w) => w.from <= service.from && service.to <= w.to) &&
    !person.away.some((r) => overlaps(r, service)) &&
    !person.booked.some((r) => overlaps(r, blocked))
  );
}

/** For "any available": whoever has the fewest bookings nearby. The ID makes the choice repeatable. */
export const chooseLeastBusy = (people: Person[]): Person | undefined =>
  [...people].sort((a, b) => a.booked.length - b.booked.length || a.id.localeCompare(b.id))[0];
