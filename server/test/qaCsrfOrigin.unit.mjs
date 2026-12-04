import assert from 'node:assert/strict';
import { qaServerEnvironment, QA_NGROK_ORIGIN } from '../../scripts/qaServerEnvironment.mjs';

const effectiveEnv = qaServerEnvironment({ CLIENT_ORIGIN: 'http://127.0.0.1:5180' });
assert.deepEqual(effectiveEnv.CLIENT_ORIGIN?.split(','), [
  'http://127.0.0.1:5180',
  QA_NGROK_ORIGIN,
]);
assert.equal(effectiveEnv.CLIENT_ORIGIN?.includes('*'), false);
process.env.CLIENT_ORIGIN = effectiveEnv.CLIENT_ORIGIN;

const { requireCsrf, csrfCookieName } = await import('../src/authMiddleware.js');
const { default: pool } = await import('../src/db.js');

function runCsrf(origin, cookie, header) {
  let passed = false;
  let statusCode = 200;
  let responseBody;
  const req = {
    method: 'POST',
    headers: { cookie },
    get(name) {
      if (name.toLowerCase() === 'origin') return origin;
      if (name.toLowerCase() === 'x-csrf-token') return header;
      return undefined;
    },
  };
  const res = {
    status(code) { statusCode = code; return this; },
    json(body) { responseBody = body; return this; },
  };
  requireCsrf(req, res, () => { passed = true; });
  return { passed, statusCode, responseBody };
}

assert.equal(runCsrf(QA_NGROK_ORIGIN, `${csrfCookieName}=test-token`, 'test-token').passed, true,
  'ngrok origin passes when the CSRF cookie and matching header are present');
assert.equal(runCsrf(QA_NGROK_ORIGIN, '', 'test-token').statusCode, 403,
  'missing CSRF cookie remains rejected');
assert.equal(runCsrf(QA_NGROK_ORIGIN, `${csrfCookieName}=test-token`, 'different-token').statusCode, 403,
  'mismatched CSRF header remains rejected');
assert.equal(runCsrf('https://other.example', `${csrfCookieName}=test-token`, 'test-token').statusCode, 403,
  'unconfigured origins remain rejected');
await pool.end();
console.log('PASS QA ngrok origin allowlist and CSRF cookie/header enforcement.');
