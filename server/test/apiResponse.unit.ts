import assert from 'node:assert/strict';
import { fetchApiJson, readApiJson } from '../../src/apiResponse.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
assert.deepEqual(await readApiJson(json({ ok: true })), { ok: true });
await assert.rejects(readApiJson(new Response('<html>proxy</html>', { status: 502 })), /temporalmente/);
await assert.rejects(readApiJson(new Response('<html>login</html>', { status: 200 })), /temporalmente/);
await assert.rejects(readApiJson(new Response('<html>login</html>', { status: 401 })), /sesión venció/);
await assert.rejects(readApiJson(new Response('{', { headers: { 'content-type': 'application/json' } })), /leer la respuesta/);
const original = globalThis.fetch;
try {
  globalThis.fetch = async () => json({ error: 'Sin acceso', requestId: 'abc' }, 403);
  await assert.rejects(fetchApiJson('/test'), /Sin acceso Referencia: abc/);
  globalThis.fetch = async (_url, options) => new Promise((_resolve, reject) => {
    const signal = options?.signal;
    if (signal?.aborted) reject(new DOMException('cancelled', 'AbortError'));
    else signal?.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')), { once: true });
  });
  await assert.rejects(fetchApiJson('/test', {}, 5), /tardando/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(fetchApiJson('/test', { signal: controller.signal }), { name: 'AbortError' });
  globalThis.fetch = async () => { throw new TypeError('network'); };
  await assert.rejects(fetchApiJson('/test'), /conectar/);
} finally { globalThis.fetch = original; }
console.log('PASS API JSON, proxy errors, timeout, cancellation and network failures.');
