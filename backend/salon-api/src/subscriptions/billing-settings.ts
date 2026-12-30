import type { Prisma } from '../generated/prisma/client.js';

export interface BillingSettings {
  /** Days that a paid plan keeps working after it ends. */
  graceDays: number;
  /** Shown with an open invoice, such as bank details. Without them, paid plans cannot be ordered. */
  paymentInstructions: string | null;
}
const KEY = 'billing';
const DEFAULTS: BillingSettings = { graceDays: 7, paymentInstructions: null };

export async function loadBillingSettings(db: Prisma.TransactionClient): Promise<BillingSettings> {
  const row = await db.systemSetting.findUnique({ where: { key: KEY } });
  return { ...DEFAULTS, ...(row?.value as Partial<BillingSettings> | undefined) };
}

export async function saveBillingSettings(db: Prisma.TransactionClient, settings: BillingSettings): Promise<string> {
  const value = { ...settings };
  const { id } = await db.systemSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  return id;
}
