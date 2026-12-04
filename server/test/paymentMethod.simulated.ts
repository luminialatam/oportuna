import assert from 'node:assert/strict';
import { FlowRequestError } from '../src/billing.js';
import { registerCompanyCardResponse, type CardRegistrationAdapter } from '../src/billingService.js';
import pool from '../src/db.js';

process.env.APP_PUBLIC_URL = 'https://app.example.test';

const flowCalls: string[] = [];
let savedCustomer: string | undefined;
let markedPending = false;
const adapter: CardRegistrationAdapter = {
  async assertBillingSchemaReady() {},
  async findCustomer() { return savedCustomer; },
  async saveCustomer(_companyId, _userId, customerId) { savedCustomer = customerId; },
  async markRegistrationPending() { markedPending = true; },
  async callFlow(path, input) {
    flowCalls.push(path);
    if (path === '/customer/create') {
      assert.deepEqual(input, { name: 'QA Smoke User', email: 'qa-smoke@example.com', externalId: '900001' });
      return { customerId: 'cus_test_900001' };
    }
    assert.equal(path, '/customer/register');
    assert.equal(input.customerId, 'cus_test_900001');
    assert.equal(input.url_return, 'https://app.example.test/api/billing/flow/card-confirmation');
    return { url: 'https://sandbox.flow.cl/app/web/register.php', token: 'sandbox-token-test-900001' };
  },
};

const successfulResponse = await registerCompanyCardResponse(900001, 900002, 'qa-smoke@example.com', 'QA Smoke User', adapter);
assert.equal(successfulResponse.status, 200);
assert.deepEqual(successfulResponse.body, {
  checkoutUrl: 'https://sandbox.flow.cl/app/web/register.php?token=sandbox-token-test-900001',
});
assert.deepEqual(flowCalls, ['/customer/create', '/customer/register']);
assert.equal(savedCustomer, 'cus_test_900001');
assert.equal(markedPending, true);

let invalidEmailFlowCalls = 0;
const invalidEmailResponse = await registerCompanyCardResponse(900005, 900002, 'qa-user@example.invalid', 'QA Smoke User', {
  async assertBillingSchemaReady() {},
  async findCustomer() { return undefined; },
  async saveCustomer() { throw new Error('must not persist a customer'); },
  async markRegistrationPending() { throw new Error('must not mark registration pending'); },
  async callFlow() { invalidEmailFlowCalls += 1; throw new Error('must not call Flow with a reserved email domain'); },
});
assert.equal(invalidEmailResponse.status, 409);
assert.deepEqual(invalidEmailResponse.body, {
  error: 'La cuenta necesita un correo con dominio válido para registrarse en Flow Sandbox.',
  code: 'BILLING_CONFLICT',
});
assert.equal(invalidEmailFlowCalls, 0, 'reserved test domains must be rejected before any Flow request');

const savedEnv = { flowEnv: process.env.FLOW_ENV, appEnv: process.env.APP_ENV, qaEmail: process.env.FLOW_QA_CUSTOMER_EMAIL };
process.env.FLOW_ENV = 'sandbox';
process.env.APP_ENV = 'development';
process.env.FLOW_QA_CUSTOMER_EMAIL = 'qa-override@example.com';
try {
  const overrideAdapter: CardRegistrationAdapter = {
    async assertBillingSchemaReady() {},
    async findCustomer() { return undefined; },
    async saveCustomer() {},
    async markRegistrationPending() {},
    async callFlow(path, input) {
      if (path === '/customer/create') {
        assert.equal(input.email, 'qa-override@example.com');
        return { customerId: 'cus_test_override' };
      }
      return { url: 'https://sandbox.flow.cl/app/web/register.php', token: 'sandbox-token-override' };
    },
  };
  const overrideResponse = await registerCompanyCardResponse(900006, 900002, 'account@example.invalid', 'QA Smoke User', overrideAdapter);
  assert.equal(overrideResponse.status, 200);
} finally {
  if (savedEnv.flowEnv === undefined) delete process.env.FLOW_ENV; else process.env.FLOW_ENV = savedEnv.flowEnv;
  if (savedEnv.appEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = savedEnv.appEnv;
  if (savedEnv.qaEmail === undefined) delete process.env.FLOW_QA_CUSTOMER_EMAIL; else process.env.FLOW_QA_CUSTOMER_EMAIL = savedEnv.qaEmail;
}

flowCalls.length = 0;
const idempotentAdapter: CardRegistrationAdapter = {
  ...adapter,
  async findCustomer() { return 'cus_test_900001'; },
};
const repeatedResponse = await registerCompanyCardResponse(900001, 900002, 'qa-smoke@example.invalid', 'QA Smoke User', idempotentAdapter);
assert.equal(repeatedResponse.status, 200);
assert.deepEqual(flowCalls, ['/customer/register'], 'an existing Flow customer is reused without a second customer/create');

const rejectedAdapter: CardRegistrationAdapter = {
  ...adapter,
  async findCustomer() { return undefined; },
  async callFlow() { throw new FlowRequestError('00000000-0000-4000-8000-000000000001', 401, '501'); },
};
const rejectedResponse = await registerCompanyCardResponse(900003, 900002, 'qa-smoke@example.com', 'QA Smoke User', rejectedAdapter);
assert.equal(rejectedResponse.status, 503);
assert.deepEqual(rejectedResponse.body, {
  error: 'Flow rechazó la solicitud sandbox (HTTP 401, código 501). Referencia: 00000000-0000-4000-8000-000000000001.',
  code: 'BILLING_UNAVAILABLE',
  referenceId: '00000000-0000-4000-8000-000000000001',
});

let transportLog = '';
const originalConsoleError = console.error;
console.error = (...args: unknown[]) => { transportLog = args.map(String).join(' '); };
try {
  const transportAdapter: CardRegistrationAdapter = {
    ...adapter,
    async findCustomer() { return undefined; },
    async callFlow() { throw Object.assign(new Error('network failure with private@example.com'), { code: 'ECONNRESET' }); },
  };
  const transportResponse = await registerCompanyCardResponse(900004, 900002, 'private@example.com', 'Private QA User', transportAdapter);
  assert.equal(transportResponse.status, 503);
  if (!('code' in transportResponse.body)) throw new Error('expected a transport failure response');
  assert.equal(transportResponse.body.code, 'BILLING_UNAVAILABLE');
  assert.match(transportResponse.body.referenceId ?? '', /^[0-9a-f-]{36}$/i);
  assert.match(transportLog, new RegExp(`reference=${transportResponse.body.referenceId} stage=customer_create type=Error code=ECONNRESET`));
  for (const sensitive of ['private@example.com', 'Private QA User', 'network failure']) {
    assert.equal(transportLog.includes(sensitive), false, 'transport diagnostics must not record personal data or raw errors');
  }
} finally {
  console.error = originalConsoleError;
}
await pool.end();
console.log('PASS simulated payment-method response: successful redirect, idempotent reuse, Flow rejection, and sanitized transport-error correlation.');
