import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateQuote, chileDate, fetchDailyUf, sandboxAvailable, verifiedSandboxStatus } from '../src/flowCheckoutPolicy.js';

test('cotización usa catálogo, UF e IVA del servidor', () => {
  assert.deepEqual(calculateQuote('escala', 40000), {
    plan: 'escala', priceUf: 1.2, ufValue: 40000, netClp: 48000, vatClp: 9120, totalClp: 57120,
  });
  assert.equal(calculateQuote('pro', 40000).totalClp, 90440);
  assert.throws(() => calculateQuote('crece', 40000));
  assert.throws(() => calculateQuote('vuela', 40000));
  assert.throws(() => calculateQuote('pro', NaN));
});

test('fecha chilena y fuente UF deben coincidir', async () => {
  const now = new Date('2026-12-21T02:00:00Z');
  assert.equal(chileDate(now), '2026-12-20');
  const source: typeof fetch = async url => {
    assert.equal(String(url), 'https://mindicador.cl/api/uf/20-12-2026');
    return Response.json({ codigo: 'uf', serie: [{ fecha: '2026-12-20T03:00:00Z', valor: 41590.13 }] });
  };
  assert.deepEqual(await fetchDailyUf(now, source), { date: '2026-12-20', value: 41590.13 });
  await assert.rejects(fetchDailyUf(now, async () => Response.json({
    codigo: 'uf', serie: [{ fecha: '2026-12-19T03:00:00Z', valor: 41582.1 }],
  })));
});

test('solo una respuesta verificada y coincidente confirma el pago', () => {
  const expected = { id: 'order', totalClp: 57120, token: 'token', receivedToken: 'token' };
  const status = { commerceOrder: 'order', currency: 'CLP', amount: 57120, flowOrder: 123, status: 2 };
  assert.deepEqual(verifiedSandboxStatus(status, expected), { status: 'paid', flowOrder: 123 });
  assert.equal(verifiedSandboxStatus({ ...status, status: 1 }, expected).status, 'payment_pending');
  assert.equal(verifiedSandboxStatus({ ...status, status: 3 }, expected).status, 'rejected');
  for (const mismatch of [{ amount: 1 }, { currency: 'USD' }, { commerceOrder: 'other' }, { status: 99 }]) {
    assert.throws(() => verifiedSandboxStatus({ ...status, ...mismatch }, expected));
  }
  assert.throws(() => verifiedSandboxStatus(status, { ...expected, receivedToken: 'other' }));
});

test('sandbox permanece deshabilitado en producción y sin configuración aislada', () => {
  const config = { FLOW_SANDBOX_ENABLED: 'true', FLOW_SANDBOX_API_KEY: 'test',
    FLOW_SANDBOX_SECRET_KEY: 'test', FLOW_SANDBOX_PUBLIC_URL: 'https://qa.example.invalid' };
  assert.equal(sandboxAvailable({ ...config, APP_ENV: 'production' }), false);
  assert.equal(sandboxAvailable({ ...config, APP_ENV: 'staging' }), false);
  assert.equal(sandboxAvailable({ ...config, APP_ENV: 'staging', OPORTUNA_DEPLOYMENT_PROFILE: 'isolated-staging' }), true);
  assert.equal(sandboxAvailable({ ...config, APP_ENV: 'development', NODE_ENV: 'production' }), false);
});
