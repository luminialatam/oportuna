import type { CanonicalPlanId } from '../shared/planCatalog';

const STORAGE_KEY = 'leasy.signupPlanIntent.v1';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const validPlan = (value: unknown): value is CanonicalPlanId => value === 'crece' || value === 'escala' || value === 'pro';

type PlanIntent = { plan: CanonicalPlanId; savedAt: number };
type PlanIntentStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function safeStorage(): PlanIntentStorage | null {
  try { return window.localStorage; } catch { return null; }
}

export function getPlanIntent(search: string, storage: PlanIntentStorage | null = safeStorage(), now = Date.now()): CanonicalPlanId | null {
  const params = new URLSearchParams(search);
  if (params.has('plan')) {
    const requested = params.get('plan');
    if (!validPlan(requested)) { clearPlanIntent(storage); return null; }
    try { storage?.setItem(STORAGE_KEY, JSON.stringify({ plan: requested, savedAt: now } satisfies PlanIntent)); } catch { /* Query parameter remains available for this page flow. */ }
    return requested;
  }
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlanIntent>;
    if (!validPlan(parsed.plan) || !Number.isFinite(parsed.savedAt) || now - Number(parsed.savedAt) < 0 || now - Number(parsed.savedAt) > MAX_AGE_MS) {
      storage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed.plan;
  } catch {
    clearPlanIntent(storage);
    return null;
  }
}

export function clearPlanIntent(storage: PlanIntentStorage | null = safeStorage()) {
  try { storage?.removeItem(STORAGE_KEY); } catch { /* Storage can be disabled; the server never relies on this preference. */ }
}
