import assert from 'node:assert/strict';
import { authenticatePostmarkWebhook, parsePostmarkEvent, postmarkConfig, postmarkEnabled, sendPostmark, type PostmarkStore } from '../src/postmarkTransport.js';
import { sanitizedSmtpFailureCode } from '../src/emailService.js';

const env = { POSTMARK_ENABLED: 'true', POSTMARK_SERVER_TOKEN: 'test-server-token', POSTMARK_FROM: 'contacto@leasy.cl', POSTMARK_WEBHOOK_SECRET: 'a'.repeat(40) };
const messageId = '883953f4-6105-42a2-a16a-77a8eac79483';
const message = { to: 'qa@example.invalid', purpose: 'verification' as const, subject: 'Prueba', text: 'https://example.invalid/?verifyEmail=secret-test-token', link: 'https://example.invalid/?verifyEmail=secret-test-token' };
assert.equal(postmarkEnabled({}), false);
assert.throws(() => postmarkEnabled({ POSTMARK_ENABLED: 'yes' }), /CONFIGURATION_INVALID/);
assert.throws(() => postmarkConfig({ ...env, POSTMARK_SERVER_TOKEN: '' }), /CONFIGURATION_INVALID/);
assert.throws(() => postmarkConfig({ ...env, POSTMARK_WEBHOOK_SECRET: 'short' }), /CONFIGURATION_INVALID/);
const basic = 'Basic ' + Buffer.from('leasy:' + env.POSTMARK_WEBHOOK_SECRET).toString('base64');
assert.equal(authenticatePostmarkWebhook(basic, env), true);
assert.equal(authenticatePostmarkWebhook(basic, { ...env, POSTMARK_ENABLED: 'false' }), true, 'webhook verification works before sending is enabled');
assert.equal(authenticatePostmarkWebhook('Basic bad', env), false);
let correlation = '';
const actions: string[] = [];
const store: PostmarkStore = {
  async create(id, purpose) { correlation = id; actions.push('create:' + purpose); },
  async submitted(id, outcome, providerId) { assert.equal(id, correlation); actions.push(outcome); if (outcome === 'accepted') assert.equal(providerId, messageId); },
  async event() { return true; },
};
let requests = 0;
const acceptedFetch = (async (url: unknown, options: RequestInit) => {
  requests++;
  assert.equal(url, 'https://api.postmarkapp.com/email');
  const body = JSON.parse(String(options.body));
  assert.equal(body.From, env.POSTMARK_FROM);
  assert.equal(body.Metadata.leasyCorrelationId, correlation);
  assert.equal(body.TrackLinks, 'None');
  assert.equal(body.TrackOpens, false);
  assert.equal(body.TextBody, message.text);
  assert.ok(!JSON.stringify(body.Metadata).includes('secret-test-token'));
  return Response.json({ ErrorCode: 0, MessageID: messageId });
}) as typeof fetch;
assert.equal(await sendPostmark(message, store, env, acceptedFetch), 'accepted');
assert.deepEqual(actions, ['create:verification', 'accepted']);
assert.equal(requests, 1);
const delivery = { RecordType: 'Delivery', MessageID: messageId, Metadata: { leasyCorrelationId: correlation }, DeliveredAt: '2026-12-23T03:30:00Z', Recipient: message.to, Details: message.text };
assert.equal(parsePostmarkEvent(delivery)?.kind, 'delivered');
assert.ok(!JSON.stringify(parsePostmarkEvent(delivery)).includes('secret-test-token'));
assert.equal(parsePostmarkEvent({ ...delivery, RecordType: 'Bounce', BouncedAt: delivery.DeliveredAt, TypeCode: 1 })?.bounceCode, 1);
assert.equal(parsePostmarkEvent({ ...delivery, Metadata: {} }), null);
assert.equal(parsePostmarkEvent({ ...delivery, DeliveredAt: 'invalid' }), null);
assert.equal(parsePostmarkEvent({ ...delivery, RecordType: 'SpamComplaint' }), null);
const timeoutFetch = (async () => { requests++; throw new Error(message.text); }) as typeof fetch;
await assert.rejects(sendPostmark({ ...message, purpose: 'password-reset' }, store, env, timeoutFetch), /POSTMARK_OUTCOME_UNKNOWN/);
assert.equal(requests, 2, 'no retry on uncertain outcome');
assert.equal(actions.at(-1), 'unknown');
const rejectFetch = (async () => Response.json({ ErrorCode: 300, Message: message.text }, { status: 422 })) as typeof fetch;
await assert.rejects(sendPostmark(message, store, env, rejectFetch), /POSTMARK_REJECTED/);
assert.equal(sanitizedSmtpFailureCode(new Error('POSTMARK_REJECTED')), 'POSTMARK_REJECTED');
await assert.rejects(sendPostmark(message, { ...store, async create() { throw new Error('DB unavailable'); } }, env, acceptedFetch), /DB unavailable/);
assert.equal(requests, 2, 'no send without durable tracking');
await assert.rejects(sendPostmark({ ...message, purpose: 'invitation' }, store, env, acceptedFetch), /PURPOSE_INVALID/);
console.log('PASS Postmark pilot: mocked transport, authentication, redaction, events and no retries.');
