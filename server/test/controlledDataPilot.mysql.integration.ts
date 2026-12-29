import assert from 'node:assert/strict';
import pool from '../src/db.js';
import { chileanQuotaDay } from '../src/mercadoPublicoQuota.js';

if (process.env.GITHUB_ACTIONS !== 'true' || process.env.DB_HOST !== '127.0.0.1' || process.env.DB_NAME !== 'oportuna') {
  throw new Error('Controlled pilot integration requires the isolated CI MySQL service.');
}
const codes = ['CI-CONTROLLED-A','CI-CONTROLLED-B','CI-CONTROLLED-C','CI-CONTROLLED-D'];
let calls=0;
process.env.MERCADOPUBLICO_TICKET='isolated-test-only';
globalThis.fetch=(async (input: string | URL | Request) => {
  calls++;
  const code=new URL(String(input)).searchParams.get('codigo');
  if (code===codes[1]) return new Response('',{status:503});
  return new Response(JSON.stringify({Licitaciones:{Listado:{CodigoExterno:code,CodigoEstado:5,Nombre:'Equipo de prueba',
    Items:{Cantidad:1,Listado:[{NombreProducto:'Molino industrial',Descripcion:'Acero',Categoria:'Maquinaria'}]}}}}),
    {status:200,headers:{'content-type':'application/json'}});
}) as typeof fetch;
try {
  const [existing]=await pool.query<any[]>('SELECT COUNT(*) total FROM licitaciones');
  assert.equal(Number(existing[0].total),0,'Run before other CI fixtures');
  await pool.execute(`INSERT INTO licitaciones (codigo_externo,nombre,codigo_estado,fecha_cierre,fecha_publicacion,payload_json,last_synced_at)
    VALUES (?, 'Equipo A',5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),UTC_TIMESTAMP(),JSON_OBJECT(),UTC_TIMESTAMP()),
           (?, 'Equipo B',5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),UTC_TIMESTAMP(),JSON_OBJECT(),UTC_TIMESTAMP())`,codes);
  await pool.execute("UPDATE mercado_publico_daily_quota SET chile_date=?,bootstrap_guard=0,api_blocked_date=NULL,total_requests=0,enrichment_requests=0,sync_requests=0,user_requests=0 WHERE id=1",[chileanQuotaDay(new Date())]);
  const {controlledDataPilot}=await import('../src/controlledDataPilot.js');
  const prepared=await controlledDataPilot('prepare') as any;
  assert.equal(prepared.count,2);
  assert.equal((await controlledDataPilot('prepare') as any).existing,true);
  const first=await controlledDataPilot('step',0) as any;
  const second=await controlledDataPilot('step',1) as any;
  assert.equal(first.state,'completed');
  assert.equal(first.evidence.indexedFieldsMatch,true);
  assert.equal(second.state,'failed');
  assert.equal(calls,2,'failed upstream request is never retried');
  await controlledDataPilot('step',0);
  await controlledDataPilot('step',1);
  const finished=await controlledDataPilot('finish') as any;
  assert.equal(finished.rows.length,2);
  await controlledDataPilot('step',1);
  assert.equal(calls,2,'repeated dispatch cannot call upstream again');
  assert.equal(finished.after.quota.enrichmentRequests,2);
  await pool.execute(`INSERT INTO licitaciones (codigo_externo,nombre,codigo_estado,fecha_cierre,fecha_publicacion,payload_json,last_synced_at)
    VALUES (?, 'Equipo C',5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),UTC_TIMESTAMP(),JSON_OBJECT(),UTC_TIMESTAMP())`,[codes[2]]);
  await pool.execute(`INSERT INTO licitaciones (codigo_externo,nombre,codigo_estado,fecha_cierre,fecha_publicacion,payload_json,last_synced_at)
    VALUES (?, 'Equipo D',5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),UTC_TIMESTAMP(),JSON_OBJECT(),UTC_TIMESTAMP())`,[codes[3]]);
  const v2='leasy-quality-loop-v2';
  assert.equal((await controlledDataPilot('prepare',undefined,v2) as any).count,2);
  assert.equal((await controlledDataPilot('prepare',undefined,v2) as any).existing,true);
  assert.equal((await controlledDataPilot('step',0,v2) as any).state,'completed');
  const partial=await controlledDataPilot('finish',undefined,v2) as any;
  assert.equal(partial.rows.length,2);
  const resumed=await controlledDataPilot('resume',undefined,v2) as any;
  assert.deepEqual(resumed.slots,[1]);
  assert.equal((await controlledDataPilot('step',1,v2) as any).state,'completed');
  await controlledDataPilot('finish',undefined,v2);
  await controlledDataPilot('step',0,v2);
  assert.equal((await controlledDataPilot('inspect') as any).rows.length,2,'v1 remains isolated');
  assert.equal(calls,4,'v2 resumes only the previously skipped request');
  console.log('PASS isolated controlled pilot, persistence, quota, failure and no replay.');
} finally {
  await pool.execute('DELETE FROM licitaciones WHERE codigo_externo IN (?)',[codes]);
  await pool.execute("DELETE FROM licitacion_enrichment_pilot_batches WHERE lote NOT IN (SELECT lote FROM licitacion_enrichment_pilot_items) AND estado IN ('controlled','controlled_done')");
  await pool.end();
}
