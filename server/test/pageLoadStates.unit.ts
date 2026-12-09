import assert from 'node:assert/strict';
import { captureResource, queryView } from '../../src/captureResource.js';

assert.equal(queryView({ loading: true, error: '', hasLoaded: false, count: 0 }), 'loading');
assert.equal(queryView({ loading: false, error: 'Falta tabla', hasLoaded: false, count: 0 }), 'error');
assert.equal(queryView({ loading: false, error: '', hasLoaded: true, count: 0 }), 'empty');
assert.equal(queryView({ loading: false, error: '', hasLoaded: true, count: 2 }), 'results');
assert.equal(queryView({ loading: false, error: 'La consulta falló', hasLoaded: true, count: 0 }), 'error', 'A failed refresh cannot turn an unknown empty state into “no records”.');

let attempts = 0;
const retryableLoad = async () => {
  attempts++;
  if (attempts === 1) throw new Error('Falta una tabla requerida.');
  return ['licitación'];
};
const failed = await captureResource(retryableLoad, 'No se pudo cargar.');
assert.deepEqual(failed, { ok: false, error: 'Falta una tabla requerida.' });
assert.equal(queryView({ loading: false, error: failed.ok ? '' : failed.error, hasLoaded: false, count: 0 }), 'error', 'A failed first request is not rendered as an empty result.');
const retried = await captureResource(retryableLoad, 'No se pudo cargar.');
assert.deepEqual(retried, { ok: true, value: ['licitación'] });
assert.equal(queryView({ loading: false, error: '', hasLoaded: true, count: retried.ok ? retried.value.length : 0 }), 'results');

const [companies, requests] = await Promise.all([
  captureResource(async () => { throw new Error('Falta company_subscriptions.'); }, 'No se pudieron cargar empresas.'),
  captureResource(async () => [{ id: 1 }], 'No se pudieron cargar solicitudes.'),
]);
assert.deepEqual(companies, { ok: false, error: 'Falta company_subscriptions.' });
assert.deepEqual(requests, { ok: true, value: [{ id: 1 }] }, 'A failing query cannot erase a sibling query result.');
assert.equal(queryView({ loading: false, error: companies.ok ? '' : companies.error, hasLoaded: false, count: 0 }), 'error');
assert.equal(queryView({ loading: false, error: '', hasLoaded: true, count: requests.ok ? requests.value.length : 0 }), 'results');

console.log('PASS page loading states: loading, error, empty, results, explicit retry and independent query failures.');
