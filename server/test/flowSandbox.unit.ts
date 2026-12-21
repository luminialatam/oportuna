import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFlowSandboxClient, signFlowParameters } from '../src/flowSandbox.js';
import { createHmac } from 'node:crypto';

const env = { FLOW_SANDBOX_ENABLED: 'true', FLOW_SANDBOX_API_KEY: 'test-key', FLOW_SANDBOX_SECRET_KEY: 'test-secret' };

test('firma ordena los parámetros y excluye s', () => {
  assert.equal(signFlowParameters({ b: '2', a: '1', s: 'old' }, 'secret'),
    createHmac('sha256', 'secret').update('a1b2').digest('hex'));
});

test('requiere habilitación y credenciales exclusivas de sandbox', () => {
  assert.throws(() => createFlowSandboxClient({ ...env, FLOW_SANDBOX_ENABLED: 'false' }));
  assert.throws(() => createFlowSandboxClient({ FLOW_SANDBOX_ENABLED: 'true', FLOW_API_KEY: 'production' }));
});

test('crea y consulta una orden únicamente en sandbox', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json(calls.length === 1
      ? { token: 'test-token', url: 'https://sandbox.flow.cl/app/web/pay.php' }
      : { commerceOrder: 'order-1', status: 2, amount: 1000, currency: 'CLP' });
  };
  const client = createFlowSandboxClient(env, fetcher);
  const payment = await client.createPayment({
    commerceOrder: 'order-1', subject: 'Prueba', amount: 1000, email: 'test@example.com',
    confirmationUrl: 'https://example.com/confirm', returnUrl: 'https://example.com/return',
  });
  assert.equal(new URL(payment.checkoutUrl).searchParams.get('token'), 'test-token');
  assert.equal((await client.getPaymentStatus(payment.token)).status, 2);
  assert.ok(calls.every(call => call.url.startsWith('https://sandbox.flow.cl/api/')));
  const body = calls[0].init?.body as URLSearchParams;
  assert.equal(body.get('s'), signFlowParameters(Object.fromEntries(body), 'test-secret'));
});

test('rechaza redirecciones ajenas y errores sin revelar secretos', async () => {
  const client = createFlowSandboxClient(env, async () => Response.json({ token: 'x', url: 'https://www.flow.cl/pay' }));
  await assert.rejects(client.createPayment({
    commerceOrder: 'order', subject: 'Prueba', amount: 1, email: 'test@example.com',
    confirmationUrl: 'https://example.com/confirm', returnUrl: 'https://example.com/return',
  }), /URL de Flow inválida/);
  const broken = createFlowSandboxClient(env, async () => { throw new Error('test-secret'); });
  await assert.rejects(broken.getPaymentStatus('token'), /No fue posible conectar con Flow sandbox/);
});
