import type { BillingInterval } from '../generated/prisma/enums.js';

export const SUBSCRIPTION_STATES = ['ACTIVE', 'TRIAL', 'GRACE', 'ENDED'] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

/** During GRACE everything still works. After ENDED the default plan's limits apply, and no data is lost. */
export function stateOf(
  { isTrial, endsAt }: { isTrial: boolean; endsAt: Date | null },
  graceDays: number,
  now = new Date(),
): SubscriptionState {
  if (!endsAt) return 'ACTIVE';
  if (now < endsAt) return isTrial ? 'TRIAL' : 'ACTIVE';
  return !isTrial && now < graceEnd(endsAt, graceDays) ? 'GRACE' : 'ENDED';
}

export const addDuration = (from: Date, days: number): Date => new Date(from.getTime() + days * 86_400_000);
export const graceEnd = (endsAt: Date, graceDays: number): Date => addDuration(endsAt, graceDays);

/** One month after 31 January is the last day of February. */
export function addPeriod(from: Date, interval: BillingInterval): Date {
  const result = new Date(from);
  const day = result.getUTCDate();
  result.setUTCMonth(result.getUTCMonth() + (interval === 'YEAR' ? 12 : 1));
  if (result.getUTCDate() !== day) result.setUTCDate(0);
  return result;
}
