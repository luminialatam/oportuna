import assert from 'node:assert/strict';
import pool from '../src/db.js';
import { runProactiveSearchPass, saveNewProactiveMatches } from '../src/proactiveSearchService.js';

const query = pool.query, execute = pool.execute, getConnection = pool.getConnection;
let reads = 0, writes = 0;
const existing = new Set(Array.from({ length: 200 }, (_, i) => `SIM-${i}`));
(pool as any).query = async (_sql: string, values: any[]) => {
  reads++;
  assert.equal(values[0], 77);
  return [values.slice(1).filter(code => existing.has(code)).map(listing_code => ({ listing_code })), undefined];
};
(pool as any).execute = async (_sql: string, values: any[]) => {
  writes++;
  assert.equal(values[0], 77);
  const code = values[1];
  assert.equal(code, values[5]);
  const count = existing.has(code) ? 0 : 1;
  existing.add(code);
  return [{ affectedRows: count }, undefined];
};
try {
  const items = Array.from({ length: 205 }, (_, i) => ({
    codigo_externo: `SIM-${i}`, fecha_publicacion: '2026-12-18', level: i === 204 ? 'exploratory' : 'high', score: 90,
  }));
  const result = await saveNewProactiveMatches(77, [...items, items[203]], new Date('2026-12-17T00:00:00Z'));
  assert.equal(result.created, 5);
  assert.equal(result.newMatches.length, 4);
  assert.equal(writes, 5);
  assert.equal(reads, 3);
  assert.equal((await saveNewProactiveMatches(77, items, null)).created, 0);
  assert.equal(writes, 5);
  assert.equal((await saveNewProactiveMatches(77, items, new Date('2026-12-19T00:00:00Z'))).created, 0);

  let released = false, destroyed = false;
  (pool as any).getConnection = async () => ({
    query: async (sql: string) => {
      if (sql.includes('GET_LOCK')) return [[{ acquired: 1 }], undefined];
      if (sql.includes('RELEASE_LOCK')) throw new Error('connection lost');
      throw new Error('unexpected');
    },
    release: () => { released = true; }, destroy: () => { destroyed = true; },
  });
  (pool as any).query = async () => { throw new Error('database unavailable'); };
  await assert.rejects(runProactiveSearchPass(), (error: any) => error.code === 'PROACTIVE_DUE_FAILED');
  assert.equal(destroyed, true);
  assert.equal(released, false);
  destroyed = false;
  (pool as any).getConnection = async () => ({
    query: async () => { throw new Error('acquire failed'); },
    release: () => { released = true; }, destroy: () => { destroyed = true; },
  });
  await assert.rejects(runProactiveSearchPass(), (error: any) => error.code === 'PROACTIVE_LOCK_ACQUIRE_FAILED');
  assert.equal(destroyed, true);
  assert.equal(released, false);
  console.log('PASS proactive recovery: bounded lookups, deduplication, email eligibility and lock cleanup');
} finally {
  (pool as any).query = query;
  (pool as any).execute = execute;
  (pool as any).getConnection = getConnection;
  await pool.end();
}

