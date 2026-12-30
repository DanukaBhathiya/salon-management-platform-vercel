import { Transform } from 'class-transformer';
import { parsePhoneNumberFromString } from 'libphonenumber-js';

/** International format, so that the same number is always written the same way. Invalid text is left for validation. */
export const ToPhone = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value ?? null;
    return parsePhoneNumberFromString(value, 'LK')?.number ?? (value.trim() || null);
  });
