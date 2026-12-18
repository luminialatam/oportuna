import assert from 'node:assert/strict';
import pool from '../src/db.js';
import { checkProactiveReadOnly } from '../src/proactiveReadOnlyCheck.js';

try {
  let calls = 0;
  const skipped = await checkProactiveReadOnly({
    selectCompany: async () => null,
    match: async () => { calls++; throw new Error('unexpected'); },
  });
  assert.equal(skipped.status, 'no_enabled_company');
  assert.equal(calls, 0);
  const checked = await checkProactiveReadOnly({
    selectCompany: async () => 77,
    match: async id => { assert.equal(id, 77); return { candidatesEvaluated: 12, total: 3, evaluation: { durationMs: 10 } }; },
  });
  assert.equal(checked.status, 'checked');
  assert.ok(!JSON.stringify(checked).includes('77'));
  const failed = await checkProactiveReadOnly({
    selectCompany: async () => 77,
    match: async () => { throw new Error('secret database details'); },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 'failed');
  assert.doesNotMatch(JSON.stringify(failed), /secret|database details/);
  const timeout = await checkProactiveReadOnly({
    selectCompany: async () => 77,
    match: async () => { throw new Error('El Match completo superó el límite de 30 segundos.'); },
  });
  assert.equal('code' in timeout && timeout.code, 'MATCH_DEADLINE');
  console.log('PASS read-only proactive diagnostic: skipped, checked, failure and deadline');
} finally {
  await pool.end();
}
