import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pool from '../src/db.js';
import { chileanQuotaDay, MercadoPublicoDailyQuotaError, reserveMercadoPublicoRequest } from '../src/mercadoPublicoQuota.js';

if (process.env.GITHUB_ACTIONS !== 'true' || process.env.DB_HOST !== '127.0.0.1' || process.env.DB_NAME !== 'oportuna') {
  throw new Error('Mercado Público integration test is restricted to the isolated GitHub Actions MySQL service.');
}

const now = new Date();
const day = chileanQuotaDay(now);
// Mercado Público publishes external codes in uppercase. Keep fixtures in the
// same canonical form because exact-code search normalizes the query to upper.
const codes = [`CI-ENRICH-${randomUUID().slice(0, 8)}`, `CI-EXPIRED-${randomUUID().slice(0, 8)}`, `CI-DESCRIPTION-${randomUUID().slice(0, 8)}`, `CI-MOLINA-${randomUUID().slice(0, 8)}`, `CI-PENON-${randomUUID().slice(0, 8)}`, `CI-NEGATED-${randomUUID().slice(0, 8)}`, `CI-TITLE-${randomUUID().slice(0, 8)}`, `CI-LARGEFORMAT-${randomUUID().slice(0, 8)}`].map((code) => code.toUpperCase());
const priorFetch = globalThis.fetch;
let upstreamCalls = 0;
process.env.MERCADOPUBLICO_TICKET = 'isolated-ci-test-ticket';
globalThis.fetch = (async () => {
  upstreamCalls++;
  if (upstreamCalls === 1) return new Response('temporary unavailable', { status: 503 });
  return new Response(JSON.stringify({ Licitaciones: { Listado: {
    CodigoExterno: codes[0], CodigoEstado: 5, Nombre: 'Cotización, impresiones institucionales',
    Comprador: { NombreOrganismo: 'Organismo de prueba aislado' },
    Fechas: { FechaCierre: '2030-12-31T23:59:59', FechaPublicacion: '2026-12-08T12:00:00' },
    Descripcion: 'Adquisición institucional de material de difusión.',
    Items: { Listado: [
      { NombreProducto: 'Pendón roller', Categoria: 'Impresión gráfica', Descripcion: 'Fabricación de pendones para actividad pública.' },
      { NombreProducto: 'Panel araña', Categoria: 'Gráfica', Descripcion: 'Estructura para exhibición del pendón.' },
    ] },
  } } }), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;

try {
  await pool.execute(
    `INSERT INTO licitaciones (codigo_externo,nombre,codigo_estado,fecha_cierre,fecha_publicacion,organismo,payload_json,last_synced_at)
     VALUES (?,?,5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),UTC_TIMESTAMP(),?,JSON_OBJECT(),UTC_TIMESTAMP()),
            (?,?,5,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 DAY),UTC_TIMESTAMP(),?,JSON_OBJECT(),UTC_TIMESTAMP()),
            (?, ?,5,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 DAY),UTC_TIMESTAMP(),?,JSON_OBJECT(),UTC_TIMESTAMP())`,
    [codes[0], 'Cotización, impresiones institucionales', 'Organismo de prueba aislado', codes[1], 'Adquisición de pendones vencida', 'Organismo de prueba aislado', codes[2], 'Adquisición de insumos de laboratorio', 'Organismo de prueba aislado'],
  );

  await pool.execute(
    `UPDATE mercado_publico_daily_quota SET chile_date=?,total_requests=9999,enrichment_requests=0,sync_requests=9999,user_requests=0,bootstrap_guard=0,api_blocked_date=NULL,api_block_reason=NULL WHERE id=1`,
    [day],
  );
  const globalCap = await Promise.allSettled(Array.from({ length: 8 }, () => reserveMercadoPublicoRequest('sync', now)));
  assert.equal(globalCap.filter(result => result.status === 'fulfilled').length, 1, 'concurrent reservations cannot exceed the 10,000 request daily cap');
  assert.ok(globalCap.filter(result => result.status === 'rejected').every(result => result.status === 'rejected' && result.reason instanceof MercadoPublicoDailyQuotaError));

  await pool.execute(
    `UPDATE mercado_publico_daily_quota SET total_requests=0,enrichment_requests=7999,sync_requests=0,user_requests=0 WHERE id=1`,
  );
  const enrichmentCap = await Promise.allSettled(Array.from({ length: 4 }, () => reserveMercadoPublicoRequest('enrichment', now)));
  assert.equal(enrichmentCap.filter(result => result.status === 'fulfilled').length, 1, 'enrichment leaves the daily reserve for sync and user detail requests');

  await pool.execute(
    `UPDATE mercado_publico_daily_quota SET total_requests=0,enrichment_requests=0,sync_requests=0,user_requests=0 WHERE id=1`,
  );
  const { runEnrichmentQueuePass } = await import('../src/listingEnrichment.js');
  const { searchListings } = await import('../src/smartSearch.js');
  await runEnrichmentQueuePass();
  const [failedRows] = await pool.query<any[]>(`SELECT estado,intentos FROM licitacion_enrichment WHERE codigo_externo=?`, [codes[0]]);
  assert.equal(failedRows[0]?.estado, 'failed', 'transient upstream errors persist for retry');
  assert.equal(Number(failedRows[0]?.intentos), 1);

  await pool.execute('UPDATE licitacion_enrichment SET proximo_reintento=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE) WHERE codigo_externo=?', [codes[0]]);
  await runEnrichmentQueuePass();
  const [completedRows] = await pool.query<any[]>(`SELECT estado,total_partidas FROM licitacion_enrichment WHERE codigo_externo=?`, [codes[0]]);
  assert.equal(completedRows[0]?.estado, 'completed');
  assert.equal(Number(completedRows[0]?.total_partidas), 2, 'all official item names, categories and descriptions are indexed');
  await runEnrichmentQueuePass();
  const [itemRows] = await pool.query<any[]>(`SELECT COUNT(*) total,GROUP_CONCAT(search_text SEPARATOR ' ') evidence FROM licitacion_items WHERE codigo_externo=?`, [codes[0]]);
  assert.equal(Number(itemRows[0]?.total), 2, 'repeated indexing stays idempotent without duplicate item rows');
  assert.match(String(itemRows[0]?.evidence), /Pendón roller/);
  assert.match(String(itemRows[0]?.evidence), /Impresión gráfica/);
  assert.match(String(itemRows[0]?.evidence), /Fabricación de pendones/);
  await pool.execute(
    `UPDATE licitaciones SET fecha_cierre=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 20 DAY),payload_json=JSON_OBJECT('Descripcion','Compra de reactivos para laboratorio clínico') WHERE codigo_externo=?`,
    [codes[2]],
  );
  await pool.execute(
    `INSERT INTO licitaciones (codigo_externo,nombre,codigo_estado,fecha_cierre,fecha_publicacion,organismo,payload_json,last_synced_at)
     VALUES (?, ?,5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),UTC_TIMESTAMP(),?,JSON_OBJECT(),UTC_TIMESTAMP()),
            (?, ?,5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),UTC_TIMESTAMP(),?,JSON_OBJECT(),UTC_TIMESTAMP())`,
    [codes[3], 'Concesión estacionamientos regulados Molina', 'Organismo de prueba aislado', codes[4], 'Cierre perimetral dependencias Cerro El Peñón', 'Organismo de prueba aislado'],
  );
  await pool.execute(
    `INSERT INTO licitaciones (codigo_externo,nombre,codigo_estado,fecha_cierre,fecha_publicacion,organismo,payload_json,last_synced_at)
     VALUES (?, ?,5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),UTC_TIMESTAMP(),?,JSON_OBJECT(),UTC_TIMESTAMP()),
            (?, ?,5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),UTC_TIMESTAMP(),?,JSON_OBJECT(),UTC_TIMESTAMP()),
            (?, ?,5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),UTC_TIMESTAMP(),?,JSON_OBJECT(),UTC_TIMESTAMP())`,
    [codes[5], 'Adquisición de insumos no reactivos', 'Organismo de prueba aislado', codes[6], 'Compra de reactivos clínicos', 'Organismo de prueba aislado', codes[7], 'Adquisición de señalética para actividades municipales', 'Organismo de prueba aislado'],
  );
  await pool.execute(
    `INSERT INTO licitacion_items (codigo_externo,item_index,nombre,descripcion,categoria,cantidad,unidad_medida,search_text)
     VALUES (?,0,'Toldos','Toldos de 300x300 cm con impresión full color en una cara','Publicidad impresa',2,'unidad',CONCAT_WS(' ','Toldos','Toldos de 300x300 cm con impresión full color en una cara','Publicidad impresa')),
            (?,1,'Letreros publicitarios','Pendón rolller de 100 x 200 cm, impreso full color 4/0 soporte de aluminio retráctil','Publicidad impresa',2,'unidad',CONCAT_WS(' ','Letreros publicitarios','Pendón rolller de 100 x 200 cm, impreso full color 4/0 soporte de aluminio retráctil','Publicidad impresa'))`,
    [codes[7], codes[7]],
  );

  const byItem = await searchListings({ query: 'pendones', page: 1, pageSize: 20 }, { useGroq: false, bypassCache: true });
  assert.ok(byItem.items.some((row: any) => row.codigo_externo === codes[0]), 'search finds an opportunity whose direct evidence is in indexed items');
  const itemMatch = byItem.items.find((row: any) => row.codigo_externo === codes[0]);
  assert.ok(itemMatch.evidence.some((entry: any) => entry.source === 'Partida o categoría indexada' && /Pendón roller|Impresión gráfica/.test(entry.text)), 'item-only results expose a sourced text excerpt from the indexed item');
  assert.ok(!byItem.items.some((row: any) => row.codigo_externo === codes[1]), 'active free-text search excludes expired opportunities');
  const byCategory = await searchListings({ query: 'impresión gráfica', page: 1, pageSize: 20 }, { useGroq: false, bypassCache: true });
  assert.ok(byCategory.items.some((row: any) => row.codigo_externo === codes[0]), 'ranking includes a category-only item match');
  const byDescription = await searchListings({ query: 'reactivos', page: 1, pageSize: 20 }, { useGroq: false, bypassCache: true });
  assert.ok(byDescription.items.some((row: any) => row.codigo_externo === codes[2]), 'search finds a generic title through the official description field');
  const descriptionMatch = byDescription.items.find((row: any) => row.codigo_externo === codes[2]);
  assert.ok(descriptionMatch.evidence.some((entry: any) => entry.source === 'Descripción oficial' && /Compra de reactivos/.test(entry.text)), 'description-only matches expose their actual positive evidence');
  assert.ok(byDescription.items.some((row: any) => row.codigo_externo === codes[6]), 'valid title matches for reactivos remain searchable');
  assert.ok(!byDescription.items.some((row: any) => row.codigo_externo === codes[5]), 'a title containing only “no reactivos” is excluded');
  assert.ok(!byDescription.items.some((row: any) => row.codigo_externo === codes[5] && row.evidence.some((entry: any) => /no reactivos/i.test(entry.text))), 'negated text is never surfaced as positive evidence');
  await pool.execute(`UPDATE licitacion_items SET nombre='Reactivos para análisis clínico',search_text='Reactivos para análisis clínico Insumos reactivos' WHERE codigo_externo=? LIMIT 1`, [codes[0]]);
  const byIndexedItem = await searchListings({ query: 'reactivos', page: 1, pageSize: 20 }, { useGroq: false, bypassCache: true });
  const indexedItemMatch = byIndexedItem.items.find((row: any) => row.codigo_externo === codes[0]);
  assert.ok(indexedItemMatch, 'valid indexed-item matches remain searchable');
  assert.ok(indexedItemMatch.evidence.some((entry: any) => entry.source === 'Partida o categoría indexada' && /Reactivos para análisis clínico/.test(entry.text)), 'indexed-item matches expose their actual positive evidence');
  const largeFormat = await searchListings({ query: 'impresión gran formato', page: 1, pageSize: 20 }, { useGroq: false, bypassCache: true });
  const largeFormatMatch = largeFormat.items.find((row: any) => row.codigo_externo === codes[7]);
  assert.ok(largeFormatMatch, 'large-format print search accepts a print action paired with direct banner/toldo evidence in the same indexed item');
  assert.equal(largeFormatMatch.evidence[0]?.source, 'Descripción de partida indexada', 'the first evidence rendered in the opportunity card is the exact indexed item description');
  assert.match(largeFormatMatch.evidence[0]?.text ?? '', /(?=[\s\S]*300x300 cm)(?=[\s\S]*impresión full color)(?=[\s\S]*100 x 200 cm)(?=[\s\S]*impreso full color)/i, 'the card-visible evidence retains dimensions and full-color printing text for both indexed items');
  const largeFormatEvidence = largeFormatMatch.evidence.filter((entry: any) => entry.source === 'Descripción de partida indexada').map((entry: any) => entry.text).join(' · ');
  assert.match(largeFormatEvidence, /300x300 cm/);
  assert.match(largeFormatEvidence, /impresión full color/i);
  assert.match(largeFormatEvidence, /100 x 200 cm/);
  assert.match(largeFormatEvidence, /impreso full color/i);
  const falsePositive = await searchListings({ query: 'molino coloidal', page: 1, pageSize: 20 }, { useGroq: false, bypassCache: true });
  assert.ok(!falsePositive.items.some((row: any) => row.codigo_externo === codes[3]), 'a one-token near-match such as Molina does not satisfy a two-token product query');
  assert.ok(!falsePositive.items.some((row: any) => row.codigo_externo === codes[7]), 'large-format print evidence cannot be invented as evidence for molino coloidal');
  assert.ok(!byItem.items.some((row: any) => row.codigo_externo === codes[4]), 'a short-word typo variant does not make Peñón match pendones');
  const exact = await searchListings({ query: codes[1], page: 1, pageSize: 10 }, { useGroq: false, bypassCache: true });
  assert.ok(!exact.items.some((row: any) => row.codigo_externo === codes[1]), 'exact code lookup also excludes expired published notices');
  assert.equal(upstreamCalls, 2, 'one transient request and one retry were made serially');
  process.stdout.write('PASS quota contention, active detail queue retry/idempotency, sourced item search, expiry, and exact-code expiry filtering.\n');
} finally {
  globalThis.fetch = priorFetch;
  await pool.execute(`DELETE FROM licitaciones WHERE codigo_externo IN (${codes.map(()=>'?').join(',')})`, codes);
  await pool.end();
}
