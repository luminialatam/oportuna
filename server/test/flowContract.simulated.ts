import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { billingReturnNotice } from '../../src/billingReturn.js';
import { callFlow, FlowRequestError, flowPaymentDecision, flowSignature, getSandboxFlowConfig, sanitizeFlowErrorMessage } from '../src/billing.js';

const apiKey = 'sandbox-contract-key';
const secretKey = 'sandbox-contract-secret';
const env = { FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: apiKey, FLOW_SANDBOX_SECRET_KEY: secretKey, FLOW_API_URL: 'https://www.flow.cl/api' } as NodeJS.ProcessEnv;
const requests: Array<{ path: string; parameters: Record<string, string> }> = [];
const providerStatuses: Record<string, Record<string, unknown>> = {
  valid: { status: 2, commerceOrder: 'quote-contract-1', flowOrder: 98765, currency: 'CLP', amount: 58548 },
  bad_amount: { status: 2, commerceOrder: 'quote-contract-1', flowOrder: 98765, currency: 'CLP', amount: 1 },
  bad_currency: { status: 2, commerceOrder: 'quote-contract-1', flowOrder: 98765, currency: 'USD', amount: 58548 },
};

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

let fakeServerFailure: unknown;
const fakeServer = createServer((request, response) => {
  void (async () => {
    const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
    const parameters = Object.fromEntries(new URLSearchParams(request.method === 'POST' ? await readBody(request) : requestUrl.searchParams).entries());
    requests.push({ path: requestUrl.pathname, parameters });
    assert.equal(parameters.apiKey, apiKey);
    assert.equal(parameters.s, flowSignature(parameters, secretKey), 'la firma debe incluir los parámetros y coincidir con el secreto sandbox');

    if (requestUrl.pathname === '/api/payment/create') {
      assert.equal(request.method, 'POST');
      assert.equal(parameters.commerceOrder, 'quote-contract-1');
      assert.equal(parameters.currency, 'CLP');
      assert.equal(parameters.amount, '58548');
      assert.match(parameters.urlConfirmation, /^https:\/\/app\.example\.test\/api\/billing\/flow\/payment-confirmation$/);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ url: 'https://sandbox.flow.cl/app/web/pay.php', token: 'sandbox-token-123', flowOrder: 98765 }));
      return;
    }
    if (requestUrl.pathname === '/api/payment/getStatus') {
      assert.equal(request.method, 'GET');
      const status = providerStatuses[parameters.token];
      if (!status) {
        response.writeHead(404, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ code: 404 }));
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(status));
      return;
    }
    response.writeHead(404, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ code: 404 }));
  })().catch((error) => {
    fakeServerFailure = error;
    response.writeHead(500, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ code: 500 }));
  });
});

await new Promise<void>((resolve, reject) => {
  fakeServer.once('error', reject);
  fakeServer.listen(0, '127.0.0.1', resolve);
});

try {
  const address = fakeServer.address();
  assert.ok(address && typeof address !== 'string');
  const localBase = `http://127.0.0.1:${address.port}`;
  const fakeFlowFetch: typeof fetch = async (input, init) => {
    const requested = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    assert.equal(requested.origin, 'https://sandbox.flow.cl', 'el backend debe forzar el host sandbox, aunque exista FLOW_API_URL');
    assert.ok(requested.pathname.startsWith('/api/'), 'la solicitud debe permanecer bajo el prefijo sandbox /api');
    return fetch(new URL(`${requested.pathname}${requested.search}`, localBase), init);
  };

  let diagnosticLog = '';
  const originalConsoleError = console.error;
  console.error = (message?: unknown) => { diagnosticLog += String(message); };
  let rejection: unknown;
  try {
    await callFlow('/customer/create', { name: 'Persona Falsa', email: 'private@example.invalid', externalId: 'qa-company-2' }, 'POST', async (input, init) => {
      assert.equal(String(input), 'https://sandbox.flow.cl/api/customer/create');
      assert.equal(init?.method, 'POST');
      assert.equal(new Headers(init?.headers).get('content-type'), 'application/x-www-form-urlencoded');
      const params = Object.fromEntries(new URLSearchParams(String(init?.body)).entries());
      assert.deepEqual(Object.keys(params).sort(), ['apiKey', 'email', 'externalId', 'name', 's']);
      assert.equal(params.s, flowSignature(params, secretKey));
      return new Response(JSON.stringify({ code: 501, message: 'Rejected email private@example.invalid token=secretfake123 name=Persona Falsa externalId=qa-company-2' }), { status: 401 });
    }, env);
  } catch (error) { rejection = error; }
  finally { console.error = originalConsoleError; }
  assert.ok(rejection instanceof FlowRequestError);
  assert.match((rejection as Error).message, /HTTP 401, código 501/);
  assert.match(diagnosticLog, /endpoint=\/customer\/create status=401 code=501 message="Rejected email \[redactado\] \[credencial\] \[dato_personal\] \[dato_personal\]"/);
  assert.doesNotMatch(diagnosticLog, /private@example\.invalid|secretfake123|Persona Falsa|qa-company-2|sandbox-contract-key|sandbox-contract-secret/);
  assert.equal(sanitizeFlowErrorMessage(''), 'sin_mensaje');

  let getStatusLog = '';
  console.error = (message?: unknown) => { getStatusLog += String(message); };
  try {
    await assert.rejects(() => callFlow('/customer/getRegisterStatus', { token: 'registration-token-private' }, 'GET', async (input) => {
      const requested = new URL(String(input));
      assert.equal(requested.pathname, '/api/customer/getRegisterStatus');
      assert.equal(requested.searchParams.get('token'), 'registration-token-private');
      assert.equal(requested.searchParams.get('apiKey'), apiKey);
      return new Response(JSON.stringify({ code: 501, message: 'token=registration-token-private apiKey=sandbox-contract-key' }), { status: 401 });
    }, env), FlowRequestError);
  } finally { console.error = originalConsoleError; }
  assert.match(getStatusLog, /endpoint=\/customer\/getRegisterStatus status=401 code=501/);
  assert.doesNotMatch(getStatusLog, /https:\/\/sandbox\.flow\.cl|registration-token-private|sandbox-contract-key|sandbox-contract-secret|signature=/);

  const created = await callFlow('/payment/create', {
    commerceOrder: 'quote-contract-1', subject: 'Leasy Escala', currency: 'CLP', amount: '58548',
    email: 'test@example.invalid', urlConfirmation: 'https://app.example.test/api/billing/flow/payment-confirmation',
    urlReturn: 'https://app.example.test/app/suscripcion?checkout=return&quote=quote-contract-1', timeout: '1200',
  }, 'POST', fakeFlowFetch, env);
  assert.equal(created.flowOrder, 98765);
  assert.match(created.url, /^https:\/\/sandbox\.flow\.cl\//);

  const quote = { id: 'quote-contract-1', flow_order: 98765, total_clp: 58548 };
  const firstCallbackStatus = await callFlow('/payment/getStatus', { token: 'valid' }, 'GET', fakeFlowFetch, env);
  assert.equal(flowPaymentDecision(firstCallbackStatus, quote, 'payment_pending'), 'activate');
  const repeatedCallbackStatus = await callFlow('/payment/getStatus', { token: 'valid' }, 'GET', fakeFlowFetch, env);
  assert.equal(flowPaymentDecision(repeatedCallbackStatus, quote, 'paid'), 'already-paid', 'un callback repetido no vuelve a activar ni extender el plan');

  const wrongAmount = await callFlow('/payment/getStatus', { token: 'bad_amount' }, 'GET', fakeFlowFetch, env);
  const wrongCurrency = await callFlow('/payment/getStatus', { token: 'bad_currency' }, 'GET', fakeFlowFetch, env);
  assert.equal(flowPaymentDecision(wrongAmount, quote, 'payment_pending'), 'pending');
  assert.equal(flowPaymentDecision(wrongCurrency, quote, 'payment_pending'), 'pending');
  assert.equal(requests.filter((request) => request.path === '/api/payment/getStatus' && request.parameters.token === 'valid').length, 2);

  await assert.rejects(() => callFlow('/payment/create', { commerceOrder: 'quote-contract-1' }, 'POST', async () => {
    throw new TypeError('simulated network failure');
  }, env), /simulated network failure/);
  assert.equal(billingReturnNotice('?checkout=return&plan=pro&paid=true'), 'Volviste desde Flow. El plan mostrado proviene del servidor; el retorno del navegador no confirma ni activa un pago. Si acabas de pagar, actualiza el estado.');
  assert.throws(() => getSandboxFlowConfig({ ...env, FLOW_ENV: 'production' }), /deshabilitado/);
  assert.ok(!fakeServerFailure, 'el servidor Flow falso procesó todas las solicitudes esperadas');
  console.log('PASS Flow contract simulation: sandbox payment creation, signed requests, status callbacks/idempotency, amount/currency checks, browser-return boundary, production-mode rejection, and network failure.');
} finally {
  await new Promise<void>((resolve, reject) => fakeServer.close((error) => error ? reject(error) : resolve()));
}
