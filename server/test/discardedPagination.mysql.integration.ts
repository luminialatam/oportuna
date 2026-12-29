import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import pool from '../src/db.js';
import { getDiscardedOpportunityPage } from '../src/opportunityFeedService.js';

const database = process.env.DB_NAME ?? '';
if (process.env.DB_HOST !== '127.0.0.1' ||
  !((process.env.GITHUB_ACTIONS === 'true' && database === 'oportuna') ||
    (process.env.LEASY_DISPOSABLE_TEST_DB === 'true' && /^leasy_qa_[a-z0-9_]+$/.test(database)))) {
  throw new Error('Solo se permite MySQL aislado de CI o un esquema temporal Leasy.');
}
const db = await mysql.createConnection({ host: '127.0.0.1', port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER ?? 'root', password: process.env.DB_PASSWORD ?? '', database });
try {
  await db.query('CREATE TEMPORARY TABLE licitaciones (codigo_externo VARCHAR(100) PRIMARY KEY,nombre VARCHAR(100),codigo_estado INT,fecha_cierre DATETIME,organismo VARCHAR(100),monto_estimado DECIMAL(12,2),moneda VARCHAR(10))');
  await db.query('CREATE TEMPORARY TABLE company_user_opportunity_states (company_id INT,user_id INT,codigo_externo VARCHAR(100),read_at DATETIME,dismissed_at DATETIME,first_recommended_at DATETIME)');
  for (let i = 0; i < 126; i++) {
    const code = 'QA-' + String(i).padStart(3, '0');
    await db.execute('INSERT INTO licitaciones (codigo_externo,nombre) VALUES (?,?)', [code, code]);
    await db.execute("INSERT INTO company_user_opportunity_states (company_id,user_id,codigo_externo,dismissed_at) VALUES (?,1,?,UTC_TIMESTAMP())", [i === 125 ? 2 : 1, code]);
  }
  const first = await getDiscardedOpportunityPage(db, 1, 1, 1, 50);
  const second = await getDiscardedOpportunityPage(db, 1, 1, 2, 50);
  const third = await getDiscardedOpportunityPage(db, 1, 1, 3, 50);
  assert.equal(first.total, 125);
  assert.equal(first.pages, 3);
  assert.equal(first.items.length, 50);
  assert.equal(second.items.length, 50);
  assert.equal(third.items.length, 25);
  assert.equal(new Set([...first.items, ...second.items, ...third.items].map(x => x.codigo_externo)).size, 125);
  assert.equal((await getDiscardedOpportunityPage(db, 2, 1, 1, 50)).total, 1);
  console.log('PASS MySQL discarded counts, stable pagination and company isolation.');
} finally { await db.end(); await pool.end(); }
