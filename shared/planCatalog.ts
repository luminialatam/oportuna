import catalog from './planCatalog.json' with { type: 'json' };

export const commercialCatalog = catalog;
export type CanonicalPlanId = 'crece' | 'escala' | 'pro';
export type CanonicalPlan = Omit<(typeof catalog.plans)[number], 'id'> & { id: CanonicalPlanId };
export const canonicalPlans = catalog.plans as unknown as CanonicalPlan[];
export const canonicalPlan = (id: CanonicalPlanId): CanonicalPlan => canonicalPlans.find((plan) => plan.id === id)!;

export const legacyPlanMap = catalog.legacyMapping;
export type LegacyPlanId = keyof typeof legacyPlanMap;
export type PlanId = CanonicalPlanId | LegacyPlanId;

export function resolveCanonicalPlanId(id: PlanId): CanonicalPlanId {
  return (id in legacyPlanMap ? legacyPlanMap[id as LegacyPlanId].canonicalPlanId : id) as CanonicalPlanId;
}

export function isCanonicalPlanId(value: unknown): value is CanonicalPlanId {
  return typeof value === 'string' && catalog.plans.some((plan) => plan.id === value);
}

export function isPlanId(value: unknown): value is PlanId {
  return isCanonicalPlanId(value) || (typeof value === 'string' && value in legacyPlanMap);
}

export function isPaidPlanId(value: unknown): value is Exclude<CanonicalPlanId, 'crece'> {
  return isCanonicalPlanId(value) && value !== 'crece';
}
