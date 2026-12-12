import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pool from '../src/db.js';
import { runWithCompanyContext } from '../src/companyRequestContext.js';
import { excludeCompanyOpportunity, listCompanyOpportunityExclusions, restoreCompanyOpportunity } from '../src/opportunityExclusionService.js';

const dbHost = process.env.DB_HOST || '127.0.0.1';
const dbName = process.env.DB_NAME || 'oportuna';
assert.equal(process.env.GITHUB_ACTIONS, 'true', 'This integration test may only run against the ephemeral GitHub Actions MySQL service.');
assert.ok(['127.0.0.1', 'localhost', '::1'].includes(dbHost), 'The MySQL integration test requires loopback.');
assert.equal(dbName, 'oportuna', 'The integration test refuses any database other than the dedicated CI schema.');

const suffix = randomUUID();
const listingCode = `QA-EXCLUSION-${suffix}`;
const email = `qa-exclusions-${suffix}@invalid.example`;
const companyNameA = `QA Exclusiones A ${suffix}`;
const companyNameB = `QA Exclusiones B ${suffix}`;
let companyA = 0;
let companyB = 0;
let userId = 0;

const context = (companyId: number) => ({ userId, companyId, role: 'admin' as const, platformRole: 'user' as const });

try {
  const [user] = await pool.execute<any>(
    'INSERT INTO app_users (email_normalized,password_hash) VALUES (?,?)',
    [email, 'test-only-not-a-real-password-hash'],
  );
  userId = Number(user.insertId);
  const [createdA] = await pool.execute<any>('INSERT INTO companies (nombre_comercial) VALUES (?)', [companyNameA]);
  companyA = Number(createdA.insertId);
  const [createdB] = await pool.execute<any>('INSERT INTO companies (nombre_comercial) VALUES (?)', [companyNameB]);
  companyB = Number(createdB.insertId);
  await pool.execute(
    'INSERT INTO licitaciones (codigo_externo,nombre,payload_json,last_synced_at) VALUES (?,?,JSON_OBJECT(),UTC_TIMESTAMP())',
    [listingCode, 'Licitación sintética QA; no corresponde a un proceso real'],
  );

  assert.equal(await runWithCompanyContext(context(companyA), () => excludeCompanyOpportunity(listingCode, 'Fuera del rubro de prueba')), true);
  let excludedA = await runWithCompanyContext(context(companyA), () => listCompanyOpportunityExclusions());
  assert.equal(excludedA.length, 1);
  assert.equal(excludedA[0].code, listingCode);
  assert.equal(excludedA[0].title, 'Licitación sintética QA; no corresponde a un proceso real');
  assert.equal(excludedA[0].reason, 'Fuera del rubro de prueba');

  const excludedB = await runWithCompanyContext(context(companyB), () => listCompanyOpportunityExclusions());
  assert.deepEqual(excludedB, [], 'another company must not see the exclusion');
  assert.equal(await runWithCompanyContext(context(companyB), () => restoreCompanyOpportunity(listingCode)), false, 'another company cannot restore it');
  assert.equal(await runWithCompanyContext(context(companyA), () => excludeCompanyOpportunity(`MISSING-${suffix}`, null)), false, 'only an indexed listing can be excluded');

  await runWithCompanyContext(context(companyA), () => excludeCompanyOpportunity(listingCode, 'Motivo actualizado'));
  excludedA = await runWithCompanyContext(context(companyA), () => listCompanyOpportunityExclusions());
  assert.equal(excludedA.length, 1, 'duplicate exclusion remains idempotent');
  assert.equal(excludedA[0].reason, 'Motivo actualizado');

  assert.equal(await runWithCompanyContext(context(companyA), () => restoreCompanyOpportunity(listingCode)), true);
  assert.deepEqual(await runWithCompanyContext(context(companyA), () => listCompanyOpportunityExclusions()), []);
  const [[officialListing]] = await pool.query<any[]>('SELECT codigo_externo,nombre FROM licitaciones WHERE codigo_externo=?', [listingCode]);
  assert.equal(officialListing.codigo_externo, listingCode, 'restoring visibility must not delete the indexed listing');
  assert.equal(officialListing.nombre, 'Licitación sintética QA; no corresponde a un proceso real');
  console.log('PASS MySQL exclusions: persisted, company-isolated, idempotent, restored, and did not alter the indexed listing.');
} finally {
  if (companyA || companyB) {
    await pool.execute('DELETE FROM company_opportunity_exclusions WHERE listing_code=?', [listingCode]);
    if (companyA) await pool.execute('DELETE FROM companies WHERE id=?', [companyA]);
    if (companyB) await pool.execute('DELETE FROM companies WHERE id=?', [companyB]);
  }
  if (userId) await pool.execute('DELETE FROM app_users WHERE id=?', [userId]);
  await pool.execute('DELETE FROM licitaciones WHERE codigo_externo=?', [listingCode]);
  await pool.end();
}
