import assert from 'node:assert/strict';
import { BoundedTtlCache, estimateRetainedBytes } from '../src/boundedTtlCache.js';
import { buildRuntimeMemoryDiagnostics } from '../src/runtimeMemoryDiagnostics.js';

const cache = new BoundedTtlCache<string, { text: string }>(1000, 500, 2, 100, value => value.text.length);
assert.equal(cache.set('first', { text: '123' }, 10), true);
assert.equal(cache.set('second', { text: '456' }, 11), true);
assert.equal(cache.get('first', 12)?.text, '123');
assert.equal(cache.set('third', { text: '789' }, 13), true);
assert.equal(cache.get('second', 14), undefined, 'least recently used entry is evicted to make room');
assert.equal(cache.stats().estimatedBytes, 6);
assert.equal(cache.set('too-large', { text: 'x'.repeat(501) }, 15), false);
assert.equal(cache.get('first', 111), undefined, 'expired entries are not returned');
assert.equal(cache.stats().entries, 1);
assert.equal(cache.stats().estimatedBytes, 3);
assert.ok(estimateRetainedBytes({ secret: 'not logged' }) > 0);

const diagnostics = buildRuntimeMemoryDiagnostics({
  sampledAt: '2026-11-30T12:00:00.000Z', processRole: 'web', uptimeSeconds: 12.8,
  memoryUsage: { rss: 100, heapTotal: 80, heapUsed: 40, external: 20, arrayBuffers: 10 },
  matchCache: { entries: 2, estimatedBytes: 256, maxBytes: 4096, maxEntryBytes: 1024 },
});
assert.deepEqual(diagnostics.memoryBytes, { rss: 100, heapTotal: 80, heapUsed: 40, external: 20, arrayBuffers: 10 });
assert.equal(diagnostics.uptimeSeconds, 12);
assert.equal(JSON.stringify(diagnostics).includes('secret'), false);
assert.equal(Object.keys(diagnostics).some(key => /company|user|query|profile/i.test(key)), false);

process.stdout.write('memory diagnostics and bounded cache unit: PASS\n');
