import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync('shared/planCatalog.json', 'utf8'));
const publicCatalog = JSON.parse(readFileSync('Leasy.cl/dist/plan-catalog.json', 'utf8'));
const publicPage = readFileSync('Leasy.cl/dist/planes/index.html', 'utf8');
const renderer = readFileSync('scripts/buildLeasyPublicSite.mjs', 'utf8');
const subscriptionPage = readFileSync('src/SubscriptionPage.tsx', 'utf8');

assert.deepEqual(catalog.plans.map(({ id, name, priceUf, limits }) => [id, name, priceUf, limits.users, limits.analysesMonthly]), [
  ['crece', 'Crece', 0, 1, 3], ['escala', 'Escala', 1.2, 3, 30], ['pro', 'Pro', 1.9, 5, 100],
]);
assert.deepEqual(publicCatalog.plans.map(({ id, name, priceUf }) => [id, name, priceUf]), [
  ['crece', 'Crece', 0], ['escala', 'Escala', 1.2], ['pro', 'Pro', 1.9],
]);
assert.equal(publicCatalog.currency, catalog.currency);
assert.equal(publicCatalog.billingPeriod, catalog.billingPeriod);
assert.equal(publicCatalog.vatRate, catalog.vatRate);
assert.equal('legacyMapping' in publicCatalog, false);
for (const plan of catalog.plans) {
  assert.match(publicPage, new RegExp(`<h3>${plan.name}</h3>`));
  for (const benefit of plan.benefits) assert.ok(publicPage.includes(benefit), `public page omits ${benefit}`);
  assert.ok(publicPage.includes(`returnTo=%2Fapp%2Fplanes%3Fplan%3D${plan.id}`), `public CTA omits selected plan ${plan.id}`);
}
assert.match(publicPage, /1,2 UF<small>al mes \+ IVA/);
assert.match(publicPage, /1,9 UF<small>al mes \+ IVA/);
assert.match(publicPage, /Precios mensuales en UF más IVA para Escala y Pro/);
assert.doesNotMatch(publicPage, /Vuela|Brilla|49\.900|79\.900|CLP/);
assert.match(renderer, /shared\/planCatalog\.json/);
assert.match(subscriptionPage, /canonicalPlans/);
assert.match(subscriptionPage, /legacyPlanMap/);
assert.match(subscriptionPage, /Condición vigente conservada/);
assert.match(subscriptionPage, /UF al mes \+ IVA/);
assert.doesNotMatch(subscriptionPage, /Vuela|Brilla|49_900|79_900|Ahorra 15%/);
console.log('Planes públicos y de la app usan el catálogo canónico vigente y conservan condiciones legadas.');
