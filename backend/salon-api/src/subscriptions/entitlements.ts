import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { Plan, Prisma } from '../generated/prisma/client.js';
import type { PlanFeature } from '../generated/prisma/enums.js';
import { loadBillingSettings } from './billing-settings.js';
import { stateOf } from './state.js';

/**
 * The one place that decides what a business may do under its plan.
 * Limits stop additions only. Existing records keep working after a downgrade.
 */
export async function loadSubscription(db: Prisma.TransactionClient, tenantId: string) {
  // One after another, because a transaction has a single connection.
  const subscription = await db.subscription.findUniqueOrThrow({ where: { tenantId }, include: { plan: true } });
  const settings = await loadBillingSettings(db);
  const state = stateOf(subscription, settings.graceDays);
  const plan = state === 'ENDED' ? await defaultPlan(db) : subscription.plan;
  /** "plan" is what applies now. "subscription.plan" is what was chosen. */
  return { subscription, settings, state, plan };
}

export const defaultPlan = (db: Prisma.TransactionClient): Promise<Plan> => db.plan.findFirstOrThrow({ where: { isDefault: true } });

export const hasFeature = async (db: Prisma.TransactionClient, tenantId: string, feature: PlanFeature): Promise<boolean> =>
  (await loadSubscription(db, tenantId)).plan.features.includes(feature);

export async function assertFeature(db: Prisma.TransactionClient, tenantId: string, feature: PlanFeature, message: string): Promise<void> {
  if (!(await hasFeature(db, tenantId, feature))) throw new ApiException(HttpStatus.FORBIDDEN, 'FEATURE_NOT_IN_PLAN', message);
}

export type Limited = 'branch' | 'employee' | 'service';
const NAMES: Record<Limited, [one: string, many: string]> = {
  branch: ['active branch', 'active branches'],
  employee: ['active staff member', 'active staff members'],
  service: ['active service', 'active services'],
};

function countActive(db: Prisma.TransactionClient, kind: Limited, tenantId: string, id?: string): Promise<number> {
  const where = { tenantId, id, status: 'ACTIVE' } as const;
  if (kind === 'branch') return db.branch.count({ where });
  return kind === 'employee' ? db.employee.count({ where }) : db.service.count({ where });
}

/** Call before saving a record as active, while holding the tenant lock. */
export async function assertRoomFor(tx: Prisma.TransactionClient, tenantId: string, kind: Limited, id?: string): Promise<void> {
  // Editing something that is already active adds nothing.
  if (id && (await countActive(tx, kind, tenantId, id)) > 0) return;
  const { plan } = await loadSubscription(tx, tenantId);
  const limit = plan[`${kind}Limit`];
  if (limit === null || (await countActive(tx, kind, tenantId)) < limit) return;
  const [one, many] = NAMES[kind];
  throw new ApiException(
    HttpStatus.FORBIDDEN,
    'PLAN_LIMIT_REACHED',
    `The ${plan.name} plan includes ${limit} ${limit === 1 ? one : many}. The owner can change the plan.`,
  );
}

export async function usageOf(db: Prisma.TransactionClient, tenantId: string) {
  const [branches, employees, services] = await Promise.all((['branch', 'employee', 'service'] as const).map((kind) => countActive(db, kind, tenantId)));
  return { branches: branches!, employees: employees!, services: services! };
}
