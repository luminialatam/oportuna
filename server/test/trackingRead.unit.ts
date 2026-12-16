import assert from 'node:assert/strict';
import { readTracking } from '../../src/trackingRead.js';

const originalFetch = globalThis.fetch;
const signal = () => new AbortController().signal;
try {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls === 1
      ? new Response('<!DOCTYPE html><html>Unavailable</html>', { status: 200, headers: { 'content-type': 'text/html' } })
      : Response.json({ items: [1], counts: { saved: 1 } });
  };
  assert.deepEqual(await readTracking('/api/company/tracking', signal()), { items: [1], counts: { saved: 1 } });
  assert.equal(calls, 2);

  calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ error: 'expired' }, { status: 401 }); };
  await assert.rejects(readTracking('/api/company/tracking', signal()), /Inicia sesión/);
  assert.equal(calls, 1);

  const cancelled = new AbortController();
  cancelled.abort();
  await assert.rejects(readTracking('/api/company/tracking', cancelled.signal));
  assert.equal(calls, 1);
  console.log('Tracking read recovery passed.');
} finally {
  globalThis.fetch = originalFetch;
}
