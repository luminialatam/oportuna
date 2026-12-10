import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync('Leasy.cl/dist/plan-catalog.json', 'utf8'));
const service = readFileSync('server/src/subscriptionService.ts', 'utf8');
const normalizedService = service.replaceAll('_', '');
const publicPage = readFileSync('Leasy.cl/dist/planes/index.html', 'utf8');
const publicRenderer = readFileSync('Leasy.cl/dist/leasy-global.js', 'utf8');
const subscriptionPage = readFileSync('src/SubscriptionPage.tsx', 'utf8');
const authGate = readFileSync('src/AuthGate.tsx', 'utf8');

assert.deepEqual(catalog.plans.map(({ id, name, priceClp }) => [id, name, priceClp]), [
  ['crece', 'Crece', 0], ['vuela', 'Vuela', 49_900], ['brilla', 'Brilla', 79_900],
]);
for (const [id, price, annual, users, analyses] of [
  ['crece', 0, 0, 1, 3], ['vuela', 49_900, 508_980, 3, 30], ['brilla', 79_900, 814_980, 5, 100],
]) {
  assert.match(normalizedService, new RegExp(`${id}: \\{ id: '${id}', name: '[^']+', priceClp: ${price}, annualPriceClp: ${annual}, users: ${users}, analysesMonthly: ${analyses}`));
}
assert.match(publicRenderer, /plan\.priceClp/);
assert.match(publicRenderer, /\/app\/planes\?plan=\$\{plan\.id\}/);
assert.match(publicRenderer, /Recomendado para equipos pequeños/);
assert.match(publicPage, /solicitud no realiza cobros/);
assert.doesNotMatch(publicPage, /30 días de prueba|Prueba 100% gratuita|Valores en UF/i);
assert.match(subscriptionPage, /Recomendado/);
assert.match(subscriptionPage, /Plan vigente de tu empresa/);
assert.match(subscriptionPage, /modalidad \{summary\.billingPeriod/);
assert.match(authGate, /params\.get\('intent'\) === 'register'/);
console.log('Planes públicos y privados coinciden con precios, límites y planes admitidos por la suscripción.');
