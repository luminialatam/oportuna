import assert from 'node:assert/strict';
import { canonicalCurrentPlanId, planEquivalence } from './subscriptionPlanPresentation.js';

assert.equal(canonicalCurrentPlanId({ id: 'brilla', legacy: true, canonicalPlanId: 'pro' }), null);
assert.equal(planEquivalence({ id: 'brilla', legacy: true, canonicalPlanId: 'pro' }), 'pro');
assert.equal(canonicalCurrentPlanId({ id: 'vuela', legacy: true, canonicalPlanId: 'escala' }), null);
assert.equal(planEquivalence({ id: 'vuela', legacy: true, canonicalPlanId: 'escala' }), 'escala');
assert.equal(canonicalCurrentPlanId({ id: 'pro' }), 'pro');
assert.equal(canonicalCurrentPlanId({ id: 'escala' }), 'escala');
process.stdout.write('Legacy plans remain current without marking their catalog equivalence as current.\n');
