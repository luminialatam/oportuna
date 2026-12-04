import assert from 'node:assert/strict';
import catalog from './planCatalog.json' with { type: 'json' };
import { canonicalPlans, isCanonicalPlanId, resolveCanonicalPlanId } from './planCatalog.js';

assert.deepEqual(canonicalPlans.map((plan) => [plan.id, plan.name, plan.priceUf]), [['crece', 'Crece', 0], ['escala', 'Escala', 1.2], ['pro', 'Pro', 1.9]]);
assert.equal(catalog.billingPeriod, 'monthly');
assert.equal(catalog.vatRate, 0.19);
assert.equal(catalog.trialDays, 30);
assert.ok(canonicalPlans.every((plan) => plan.description.length > 0 && plan.benefits.length > 0));
assert.equal(resolveCanonicalPlanId('vuela'), 'escala');
assert.equal(resolveCanonicalPlanId('brilla'), 'pro');
assert.equal(isCanonicalPlanId('escala'), true);
assert.equal(isCanonicalPlanId('vuela'), false);
console.log('Catálogo compartido y mapeo legado verificados.');
