import assert from 'node:assert/strict';
import { probeLeasy } from '../../scripts/leasyProductionProbe.mjs';

function fixture(path) {
  if (path === '/api/health') return Response.json({ ok: true, mysql: true });
  if (path === '/api/auth/email-mode') return Response.json({ mode: 'smtp' });
  return new Response('<div id="root"></div><script src="/app/assets/app-123.js"></script>', { headers: { 'content-type': 'text/html' } });
}
const healthy = await probeLeasy('https://example.test', async (url) => fixture(url.pathname));
assert.equal(healthy.ok, true);
assert.equal(healthy.results.length, 3);
const html = await probeLeasy('https://example.test', async (url) => url.pathname === '/api/health'
  ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }) : fixture(url.pathname));
assert.equal(html.ok, false);
assert.equal(html.results[0].outcome, 'invalid_contract');
const failed = await probeLeasy('https://example.test', async () => new Response(null, { status: 503 }));
assert.equal(failed.results[0].outcome, 'http_error');
const timed = await probeLeasy('https://example.test', async () => { throw new DOMException('timeout', 'TimeoutError'); });
assert.equal(timed.results[0].outcome, 'timeout');
await assert.rejects(probeLeasy('http://example.test'), /HTTPS/);
console.log('PASS production probe contracts, HTTP errors and timeout');
