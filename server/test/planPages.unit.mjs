import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync('shared/planCatalog.json', 'utf8'));
const publicCatalog = JSON.parse(readFileSync('Leasy.cl/dist/plan-catalog.json', 'utf8'));
const publicPage = readFileSync('Leasy.cl/dist/planes/index.html', 'utf8');
const globalScript = readFileSync('Leasy.cl/dist/leasy-global.js', 'utf8');
const subscriptionPage = readFileSync('src/SubscriptionPage.tsx', 'utf8');

assert.deepEqual(catalog.plans.map(({ id, name, priceUf, limits }) => [id, name, priceUf, limits.users, limits.analysesMonthly]), [
  ['crece', 'Crece', 0, 1, 3], ['escala', 'Escala', 1.2, 3, 30], ['pro', 'Pro', 1.9, 5, 100],
]);
assert.deepEqual(publicCatalog.plans.map(({ id, name, priceUf, limits }) => [id, name, priceUf, limits.users, limits.analysesMonthly]), [
  ['crece', 'Crece', 0, 1, 3], ['escala', 'Escala', 1.2, 3, 30], ['pro', 'Pro', 1.9, 5, 100],
]);
assert.equal(publicCatalog.currency, catalog.currency);
assert.equal(publicCatalog.billingPeriod, catalog.billingPeriod);
assert.equal(publicCatalog.vatRate, catalog.vatRate);
assert.equal(publicCatalog.trialDays, catalog.trialDays);
assert.equal(catalog.trialDays, 0, 'a trial is not advertised until the backend supports a bounded, non-repeatable entitlement');
assert.equal('legacyMapping' in publicCatalog, false);
assert.match(publicPage, /data-leasy-plan-catalog/);
assert.match(publicPage, /Valores mensuales en UF más IVA/);
assert.doesNotMatch(publicPage, /Escala y Pro incluyen 30 días de prueba/i);
assert.match(publicPage, /Por ahora no hay una prueba gratis habilitada/);
assert.ok(globalScript.includes("fetch('/plan-catalog.json'"));
assert.ok(globalScript.includes('?plan=${encodeURIComponent(plan.id)}&intent=register'));
assert.match(globalScript, /TRIAL_DAYS > 0/);
for (const plan of catalog.plans) {
  for (const benefit of plan.benefits) assert.ok(JSON.stringify(publicCatalog).includes(benefit), 'public catalog omits ' + benefit);
}
assert.doesNotMatch(JSON.stringify(publicCatalog), /Vuela|Brilla|49\\.900|79\\.900|CLP/);
assert.doesNotMatch(publicPage, /Vuela|Brilla|49\\.900|79\\.900/);
assert.match(subscriptionPage, /canonicalPlans/);
assert.match(subscriptionPage, /legacyPlanMap/);
assert.match(subscriptionPage, /Condición vigente conservada/);
assert.ok(subscriptionPage.includes('UF al mes + IVA'));
assert.doesNotMatch(subscriptionPage, /Vuela|Brilla|49_900|79_900|Ahorra 15%/);
console.log('Planes públicos y de la app usan el catálogo canónico; los nombres legados no se publican y sus condiciones guardadas se conservan.');
