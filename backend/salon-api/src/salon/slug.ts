import { randomBytes } from 'node:crypto';

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A public web address from a name. Names without Latin letters get a random one. */
export function slugFor(name: string, unique = false): string {
  const base = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 50)
    .replace(/^-+|-+$/g, '');
  const usable = base.length >= 3;
  if (usable && !unique) return base;
  return `${usable ? base : 'salon'}-${randomBytes(3).toString('hex')}`;
}
