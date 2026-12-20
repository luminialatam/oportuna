import assert from 'node:assert/strict';
import pool from '../src/db.js';
import { proactivePublicationPolicy } from '../src/proactivePublicationPolicy.js';
import { checkProactiveReadOnly, safeProactiveErrorCode, probeProactiveLock, summarizeProactiveSelection } from '../src/proactiveReadOnlyCheck.js';

try {
  const cutoff = new Date('2026-12-20T21:28:36Z');
  assert.deepEqual(proactivePublicationPolicy(null, cutoff), { store: true, notify: false, missingDate: true });
  assert.deepEqual(proactivePublicationPolicy('invalid', null), { store: true, notify: false, missingDate: true });
  assert.deepEqual(proactivePublicationPolicy('2026-12-19', cutoff), { store: false, notify: false, missingDate: false });
  assert.deepEqual(proactivePublicationPolicy('2026-12-20', cutoff), { store: true, notify: true, missingDate: false });
  assert.deepEqual(proactivePublicationPolicy('2026-12-19', null), { store: true, notify: true, missingDate: false });
  assert.deepEqual(summarizeProactiveSelection([
    { codigo_externo: 'A', fecha_publicacion: '2026-12-19' },
    { codigo_externo: 'B', fecha_publicacion: '2026-12-19' },
    { codigo_externo: 'C', fecha_publicacion: '2026-12-20' },
    { codigo_externo: 'D' }, { codigo_externo: 'C' }, {},
  ], new Set(['A']), '2026-12-20T21:28:36Z'), {
    alreadyStored: 1, outsideWindow: 1, missingPublicationDate: 1, eligibleNotStored: 2, missingCode: 1,
  });
  assert.equal(summarizeProactiveSelection([{ codigo_externo: 'B' }], new Set(), null).eligibleNotStored, 1);
  let calls = 0;
  const skipped = await checkProactiveReadOnly({
    selectCompany: async () => null,
    match: async () => { calls++; throw new Error('unexpected'); },
    persistence: async () => { throw new Error('unexpected'); },
  });
  assert.equal(skipped.status, 'no_enabled_company');
  assert.equal(calls, 0);
  const checked = await checkProactiveReadOnly({
    selectCompany: async () => 77,
    match: async id => { assert.equal(id, 77); return { candidatesEvaluated: 12, total: 3, evaluation: { durationMs: 10 } }; },
    persistence: async id => { assert.equal(id, 77); return { storedMatches: 5, recentMatches: 2, lastCheckedAt: null, hasError: false, errorCode: null, lock: { status: 'ok', operation: 'release' } }; },
  });
  assert.equal(checked.status, 'checked');
  assert.equal(safeProactiveErrorCode('PROACTIVE_SAVE_FAILED'), 'PROACTIVE_SAVE_FAILED');
  assert.equal(safeProactiveErrorCode('secret database details'), 'OTHER');
  let released = 0, destroyed = 0;
  const fake = (answers: unknown[]) => async () => ({
    query: async () => { const answer = answers.shift(); if (answer instanceof Error) throw answer; return [[answer]]; },
    release: () => { released++; }, destroy: () => { destroyed++; },
  }) as any;
  assert.equal((await probeProactiveLock(fake([{ acquired: 1 }, { released: 1 }]))).status, 'ok');
  assert.equal((await probeProactiveLock(fake([{ acquired: 0 }]))).status, 'busy');
  const lockFailure = await probeProactiveLock(fake([Object.assign(new Error('private'), { code: 'ER_ACCESS_DENIED_ERROR' })]));
  assert.deepEqual(lockFailure, { status: 'failed', operation: 'acquire', code: 'ER_ACCESS_DENIED_ERROR' });
  assert.equal((await probeProactiveLock(fake([{ acquired: 1 }, new Error('private')]))).operation, 'release');
  assert.equal(released, 2); assert.equal(destroyed, 2);
  assert.equal('persistence' in checked && checked.persistence.storedMatches, 5);
  assert.ok(!JSON.stringify(checked).includes('77'));
  const failed = await checkProactiveReadOnly({
    selectCompany: async () => 77,
    match: async () => { throw new Error('secret database details'); },
    persistence: async () => { throw new Error('unexpected'); },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 'failed');
  assert.doesNotMatch(JSON.stringify(failed), /secret|database details/);
  const timeout = await checkProactiveReadOnly({
    selectCompany: async () => 77,
    match: async () => { throw new Error('El Match completo superó el límite de 30 segundos.'); },
    persistence: async () => { throw new Error('unexpected'); },
  });
  assert.equal('code' in timeout && timeout.code, 'MATCH_DEADLINE');
  const persistenceFailure = await checkProactiveReadOnly({
    selectCompany: async () => 77,
    match: async () => ({ candidatesEvaluated: 1, total: 1, evaluation: { durationMs: 1 } }),
    persistence: async () => { throw new Error('secret'); },
  });
  assert.equal('stage' in persistenceFailure && persistenceFailure.stage, 'persistence');
  console.log('PASS read-only proactive diagnostic: skipped, checked, failure and deadline');
} finally {
  await pool.end();
}
