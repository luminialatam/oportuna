import assert from 'node:assert/strict';
import { buildUfQuote, callFlow, chileanToday, downgradeForExpiry, flowPaymentDecision, flowSignature, getDailyUf, getSandboxFlowConfig, parseSiiUfTable, safeFlowRedirect } from '../src/billing.js';
import { startCompanyTrialOnConnection } from '../src/subscriptionState.js';

assert.deepEqual(buildUfQuote('escala', '2026-11-30', 41000), { planId: 'escala', ufDate: '2026-11-30', ufValue: 41000, priceUf: 1.2, netClp: 49200, vatClp: 9348, totalClp: 58548 });
assert.deepEqual(buildUfQuote('pro', '2026-11-30', 41000), { planId: 'pro', ufDate: '2026-11-30', ufValue: 41000, priceUf: 1.9, netClp: 77900, vatClp: 14801, totalClp: 92701 });
assert.throws(() => buildUfQuote('pro', '2026-11-30', 0), /UF inválido/);

const values = Array.from({ length: 12 }, (_, index) => index === 10 ? '41.439,89' : '1.000,00');
const fixture = `<html><h1>UF 2026</h1><table><tr><td>30</td>${values.map((value) => `<td>${value}</td>`).join('')}</tr></table></html>`;
assert.equal(parseSiiUfTable(fixture, '2026-11-30'), 41439.89);
assert.equal(parseSiiUfTable(fixture, '2026-10-30'), 1000);
assert.equal(parseSiiUfTable(fixture, '2025-11-30'), null);
assert.equal(parseSiiUfTable(fixture, 'fecha-inválida'), null);
assert.equal(chileanToday(new Date('2026-12-01T02:00:00.000Z')), '2026-11-30');
await assert.rejects(() => getDailyUf('2026-11-30', async () => new Response('unavailable', { status: 503 })), /HTTP 503/);

assert.throws(() => getSandboxFlowConfig({ FLOW_ENV: 'production', FLOW_SANDBOX_API_KEY: 'test-key', FLOW_SANDBOX_SECRET_KEY: 'test-secret' }), /deshabilitado/);
assert.throws(() => getSandboxFlowConfig({ FLOW_ENV: 'sandbox' }), /Faltan las credenciales/);
assert.equal(getSandboxFlowConfig({ FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: 'sandbox-test-key', FLOW_SANDBOX_SECRET_KEY: 'sandbox-test-secret' }).apiBase, 'https://sandbox.flow.cl/api');
assert.equal(flowSignature({ apiKey: 'test', z: '2', a: '1' }, 'sandbox-secret'), flowSignature({ a: '1', z: '2', apiKey: 'test' }, 'sandbox-secret'));
assert.equal(flowSignature({ apiKey: 'dummy', email: 'dummy@example.invalid', externalId: '42', name: 'Test User' }, 'sandbox-secret-fixture'), '440dccf43b0170f24caefedb2622e395176df33eaa000c75901cd606c68be2c6');
assert.match(safeFlowRedirect('https://sandbox.flow.cl/app/payment', 'abcdefgh'), /token=abcdefgh/);
assert.throws(() => safeFlowRedirect('https://evil.example/checkout', 'abcdefgh'), /origen.*no permitido/);

const flowEnv = { FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: 'sandbox-test-key', FLOW_SANDBOX_SECRET_KEY: 'sandbox-test-secret' };
let flowUrl = '';
let flowBody = '';
let flowContentType = '';
const flowLogs: string[] = [];
const originalConsoleError = console.error;
console.error = (...args: unknown[]) => { flowLogs.push(args.map(String).join(' ')); };
try {
  await assert.rejects(() => callFlow('/customer/create', { name: 'Persona Privada', email: 'persona@example.invalid', externalId: '123456789' }, 'POST', async (input, init) => {
    flowUrl = String(input);
    flowContentType = new Headers(init?.headers).get('content-type') ?? '';
    flowBody = String(init?.body ?? '');
    return new Response(JSON.stringify({ code: 501, message: 'Rechazo de Persona Privada persona@example.invalid token=sandbox-token-secret cuenta 123456789' }), { status: 401, headers: { 'content-type': 'application/json' } });
  }, flowEnv), /Flow rechazó la solicitud sandbox \(HTTP 401, código 501\).*Referencia: [0-9a-f-]{36}/i);
} finally { console.error = originalConsoleError; }
assert.match(flowLogs.join('\n'), /reference=[0-9a-f-]{36} endpoint=\/customer\/create status=401 code=501/);
assert.match(flowLogs.join('\n'), /message="Rechazo de \[redactado\] \[redactado\] \[credencial\] cuenta \[redactado\]"/);
for (const sensitive of ['Persona Privada', 'persona@example.invalid', 'sandbox-token-secret', '123456789', 'sandbox-test-key', 'sandbox-test-secret']) assert.ok(!flowLogs.join('\n').includes(sensitive), `el diagnóstico no debe incluir ${sensitive}`);
assert.ok(flowUrl.startsWith('https://sandbox.flow.cl/api/customer/create'));
assert.ok(!flowUrl.includes('flow.cl/api/customer/create?'), 'la creación de cliente debe enviarse por POST y no exponer parámetros en la URL');
assert.equal(flowContentType, 'application/x-www-form-urlencoded');
const signedForm = new URLSearchParams(flowBody);
const sentSignature = signedForm.get('s') ?? '';
signedForm.delete('s');
assert.equal(sentSignature, flowSignature(Object.fromEntries(signedForm.entries()), flowEnv.FLOW_SANDBOX_SECRET_KEY));

const status = { status: 2, commerceOrder: 'quote-1', flowOrder: 12345, currency: 'CLP', amount: 58548 };
const quote = { id: 'quote-1', flow_order: 12345, total_clp: 58548 };
assert.equal(flowPaymentDecision(status, quote, 'payment_pending'), 'activate');
assert.equal(flowPaymentDecision(status, quote, 'paid'), 'already-paid');
assert.notEqual(flowPaymentDecision({ ...status, amount: 1 }, quote, 'payment_pending'), 'activate');
assert.notEqual(flowPaymentDecision({ ...status, currency: 'USD' }, quote, 'payment_pending'), 'activate');
assert.notEqual(flowPaymentDecision({ ...status, commerceOrder: 'other' }, quote, 'payment_pending'), 'activate');
assert.equal(flowPaymentDecision({ ...status, status: 1 }, quote, 'payment_pending'), 'pending');
assert.equal(flowPaymentDecision({ ...status, status: 3 }, quote, 'payment_pending'), 'reject');

assert.equal(downgradeForExpiry({ status: 'trialing', trialEndsAt: '2026-11-29T00:00:00.000Z' }, Date.parse('2026-11-30T00:00:00.000Z')), true);
assert.equal(downgradeForExpiry({ status: 'trialing', trialEndsAt: '2026-12-01T00:00:00.000Z' }, Date.parse('2026-11-30T00:00:00.000Z')), false);
assert.equal(downgradeForExpiry({ status: 'active', paidUntil: '2026-11-29T00:00:00.000Z' }, Date.parse('2026-11-30T00:00:00.000Z')), true);
assert.equal(downgradeForExpiry({ status: 'free', trialEndsAt: '2026-11-29T00:00:00.000Z' }, Date.parse('2026-11-30T00:00:00.000Z')), false);
let trialUpdate = '';
const mockConnection: any = {
  query: async (sql: any) => [String(sql).includes('SELECT plan') ? [{ plan: 'crece', trial_started_at: null }] : { affectedRows: 0 }, []],
  execute: async (sql: any) => { trialUpdate = String(sql); return [{ affectedRows: 1 }, []]; },
};
const trialResult = await startCompanyTrialOnConnection(mockConnection, 4, 8, 'escala');
assert.equal(trialResult, 'started');
assert.match(trialUpdate, /INTERVAL 30 DAY/);
assert.match(trialUpdate, /paid_until=NULL/);
assert.doesNotMatch(trialUpdate, /card|flow/i);
console.log('Cotización UF/IVA, fallos, sandbox, callback repetido y vencimiento verificados.');
