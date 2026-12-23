import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits. Only the hash is ever stored. */
export const generateToken = (): string => randomBytes(32).toString('base64url');

/** A plain hash is enough because the input is random, unlike a password. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
