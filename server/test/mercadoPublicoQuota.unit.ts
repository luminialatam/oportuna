import assert from 'node:assert/strict';
import { chileanQuotaDay, nextChileDayStart } from '../src/mercadoPublicoQuota.js';
import pool from '../src/db.js';

for (const instant of [
  new Date('2026-12-08T03:59:59.000Z'), // 00:59:59 in Chile summer time
  new Date('2026-06-08T03:59:59.000Z'), // 23:59:59 in Chile winter time
]) {
  const day = chileanQuotaDay(instant);
  const next = nextChileDayStart(instant);
  assert.notEqual(chileanQuotaDay(next), day, 'next budget starts on the next Chilean calendar day');
  assert.equal(chileanQuotaDay(new Date(next.getTime() - 1000)), day, 'the previous second stays in the current Chilean day');
}

const beforeSummerMidnight = new Date('2026-12-08T02:59:59.000Z');
assert.equal(chileanQuotaDay(beforeSummerMidnight), '2026-12-07');
assert.equal(chileanQuotaDay(nextChileDayStart(beforeSummerMidnight)), '2026-12-08');
const beforeWinterMidnight = new Date('2026-06-08T03:59:59.000Z');
assert.equal(chileanQuotaDay(beforeWinterMidnight), '2026-06-07');
assert.equal(chileanQuotaDay(nextChileDayStart(beforeWinterMidnight)), '2026-06-08');

process.stdout.write('PASS Mercado Público Chile-day quota boundaries, including summer and winter offsets.\n');
await pool.end();
