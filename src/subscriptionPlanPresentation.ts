import type { CanonicalPlanId } from '../shared/planCatalog.js';

type SubscriptionPlanIdentity = { id: CanonicalPlanId | 'vuela' | 'brilla'; legacy?: boolean; canonicalPlanId?: CanonicalPlanId };

export function canonicalCurrentPlanId(plan: SubscriptionPlanIdentity | null | undefined): CanonicalPlanId | null {
  if (!plan || plan.legacy || plan.id === 'vuela' || plan.id === 'brilla') return null;
  return plan.id;
}

export function planEquivalence(plan: SubscriptionPlanIdentity | null | undefined): CanonicalPlanId | null {
  if (!plan) return null;
  return plan.canonicalPlanId ?? (plan.id === 'vuela' ? 'escala' : plan.id === 'brilla' ? 'pro' : null);
}
