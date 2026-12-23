import { Transform } from 'class-transformer';

// PostgreSQL text cannot hold NUL, so it is removed instead of causing a server error.
const clean = (value: string): string => value.replaceAll('\0', '').trim();

/** Trims the text. */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? clean(value) : value));

/** Trims the text, and treats empty or missing text as "not set". */
export const TrimToNull = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? clean(value) || null : (value ?? null)));
