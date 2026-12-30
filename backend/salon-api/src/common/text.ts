/** Names are chosen by users, so they must not be able to shape an email. */
export const singleLine = (text: string): string => text.replace(/\s+/g, ' ');

/** Prisma passes these through to LIKE as wildcards. */
export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&');
