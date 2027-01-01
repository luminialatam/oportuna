import pool from './db.js';
import type { RowDataPacket } from 'mysql2';
import { getByCode } from './mercadoPublico.js';
import { mercadoPublicoDailyUsage } from './mercadoPublicoQuota.js';
import { listItems, storeDetail, text } from './listingEnrichment.js';
import { scoreCatalogMatch } from './commercialMatching.js';
import { searchListings } from './smartSearch.js';

// A durable identifier makes repeated workflow dispatches resume/report the same pilot.
export const PILOT_LIMITS = { 'leasy-quality-loop-v1': 10, 'leasy-quality-loop-v2': 25, 'leasy-quality-loop-v3': 100, 'leasy-quality-loop-v4-1': 100, 'leasy-quality-loop-v4-2': 100, 'leasy-quality-loop-v4-3': 100, 'leasy-quality-loop-v4-4': 100, 'leasy-quality-loop-v4-5': 100, 'leasy-quality-loop-v4-6': 100, 'leasy-quality-loop-v4-7': 100, 'leasy-quality-loop-v4-8': 100, 'leasy-quality-loop-v4-9': 100, 'leasy-quality-loop-v4-10': 100, 'leasy-quality-loop-v4-11': 100, 'leasy-quality-loop-v4-12': 100, 'leasy-quality-loop-v4-13': 100, 'leasy-quality-loop-v4-14': 100, 'leasy-quality-loop-v4-15': 100, 'leasy-quality-loop-v4-16': 100, 'leasy-quality-loop-v4-17': 100, 'leasy-quality-loop-v4-18': 100, 'leasy-quality-loop-v4-19': 100, 'leasy-quality-loop-v4-20': 100, 'leasy-quality-loop-v4-21': 100, 'leasy-quality-loop-v4-22': 100, 'leasy-quality-loop-v4-23': 100, 'leasy-quality-loop-v4-24': 100, 'leasy-quality-loop-v4-25': 100, 'leasy-quality-loop-v4-26': 100, 'leasy-quality-loop-v4-27': 100, 'leasy-quality-loop-v4-28': 100, 'leasy-quality-loop-v4-29': 100, 'leasy-quality-loop-v4-30': 100, 'leasy-quality-loop-v4-31': 100, 'leasy-quality-loop-v4-32': 100, 'leasy-quality-loop-v4-33': 100, 'leasy-quality-loop-v4-34': 100, 'leasy-quality-loop-v4-35': 100, 'leasy-quality-loop-v4-36': 100, 'leasy-quality-loop-v4-37': 100, 'leasy-quality-loop-v4-38': 100, 'leasy-quality-loop-v4-39': 100, 'leasy-quality-loop-v4-40': 100 } as const;
type FixedPilotRun = keyof typeof PILOT_LIMITS;
export type PilotRun = FixedPilotRun | `leasy-incremental-${string}`;
function isIncremental(run: string) { return /^leasy-incremental-\d{8}$/.test(run); }
function isControlled(run: string) { return run.startsWith('leasy-quality-loop-v4-') || isIncremental(run); }
function runLimit(run: PilotRun) {
  if (isIncremental(run)) return 100;
  if (Object.prototype.hasOwnProperty.call(PILOT_LIMITS,run)) return PILOT_LIMITS[run as FixedPilotRun];
  throw new Error('INVALID_RUN');
}
function requireCurrentIncremental(run: PilotRun) {
  if (isIncremental(run) && run !== 'leasy-incremental-'+new Date().toISOString().slice(0,10).replace(/-/g,''))
    throw new Error('INCREMENTAL_DATE_EXPIRED');
}
const DEFAULT_RUN: PilotRun = 'leasy-quality-loop-v1';
const LOCK = 'oportuna_enrichment_worker';
type Row = RowDataPacket & Record<string, any>;
type StoredItem = { item_index: number; nombre: string | null; descripcion: string | null; categoria: string | null };
const number = (v: unknown) => Number(v) || 0;
export function pilotLimit(remaining: number, enrichmentRemaining: number, blocked: boolean, limit = 10) {
  return blocked ? 0 : Math.max(0, Math.min(limit, Math.floor(remaining), Math.floor(enrichmentRemaining))) || 0;
}
export function officialItemsKnown(detail: Record<string, any>) {
  const items = detail.Items;
  if (!items || typeof items !== 'object') return false;
  if (Array.isArray(items.Listado)) {
    const count = items.Cantidad == null ? items.Listado.length : Number(items.Cantidad);
    return count === items.Listado.length && items.Listado.every((v: unknown) => v != null && typeof v === 'object' && !Array.isArray(v));
  }
  if (items.Listado && typeof items.Listado === 'object' && !Array.isArray(items.Listado)) return true;
  return items.Listado == null && items.Cantidad != null && String(items.Cantidad).trim() === '0';
}
export function expectedPilotItems(detail: Record<string, any>) {
  return listItems(detail).flatMap((item, index) => {
    const nombre = text(item.NombreProducto ?? item.Nombre, 1000);
    const descripcion = text(item.Descripcion, 16000);
    const categoria = text(item.Categoria ?? item.CodigoCategoria, 255);
    return nombre || descripcion || categoria ? [{ index, nombre, descripcion, categoria }] : [];
  });
}
export function samePilotItems(expected: ReturnType<typeof expectedPilotItems>, stored: StoredItem[]) {
  return expected.length === stored.length && expected.every((item, i) =>
    item.index === number(stored[i].item_index) && item.nombre === stored[i].nombre &&
    item.descripcion === stored[i].descripcion && item.categoria === stored[i].categoria);
}
async function snapshot() {
  const [rows] = await pool.query<Row[]>(`SELECT COUNT(*) active,
    SUM(e.codigo_externo IS NULL) absent,
    SUM(e.estado='pending') queued,SUM(e.estado='running') running,SUM(e.estado='failed') failed,
    SUM(e.estado IN ('completed','empty') AND (e.updated_at IS NULL OR e.updated_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY))) stale,
    SUM(e.estado='empty' AND e.updated_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY)) current_empty,
    SUM(e.estado='completed' AND e.updated_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY)) current_completed,
    (SELECT COUNT(DISTINCT a.codigo_externo) FROM licitacion_items a JOIN licitaciones v USING(codigo_externo) WHERE v.codigo_estado=5 AND (v.fecha_cierre IS NULL OR v.fecha_cierre>=UTC_TIMESTAMP())) with_items
    FROM licitaciones l LEFT JOIN licitacion_enrichment e USING(codigo_externo)
    WHERE l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP())`);
  const counts = Object.fromEntries(Object.entries(rows[0]).map(([key, value]) => [key, number(value)]));
  const quota = await mercadoPublicoDailyUsage();
  return { counts, quota: { totalRequests: quota.totalRequests, enrichmentRequests: quota.enrichmentRequests,
    remainingRequests: quota.remainingRequests, remainingEnrichmentRequests: quota.remainingEnrichmentRequests,
    firstDaySafetyPause: quota.firstDaySafetyPause, apiBlocked: quota.apiBlocked } };
}
async function batchRows(run: PilotRun) {
  const [rows] = await pool.query<Row[]>(`SELECT i.codigo_externo,i.lote,i.estado,i.partidas_despues,i.partidas_nuevas,
    i.codigo_error,i.duracion_ms,i.consultas_json,b.estado batch_estado,b.cobertura_inicial
    FROM licitacion_enrichment_pilot_items i JOIN licitacion_enrichment_pilot_batches b ON b.lote=i.lote
    WHERE JSON_UNQUOTE(JSON_EXTRACT(i.consultas_json,'$.controlledRun'))=?
    ORDER BY i.codigo_externo`, [run]);
  return rows;
}
function safeRow(row: Row) {
  const meta = typeof row.consultas_json === 'string' ? JSON.parse(row.consultas_json) : row.consultas_json;
  return { code: row.codigo_externo, state: row.estado, indexed: number(row.partidas_despues),
    error: row.codigo_error ?? null, durationMs: row.duracion_ms ?? null, evidence: meta?.evidence ?? null };
}
async function withLock<T>(fn: () => Promise<T>) {
  const connection = await pool.getConnection();
  let acquired = false;
  try {
    const [rows] = await connection.query<Row[]>("SELECT GET_LOCK(?,0) acquired", [LOCK]);
    acquired = number(rows[0]?.acquired) === 1;
    if (!acquired) throw new Error('PILOT_BUSY');
    return await fn();
  } finally {
    if (acquired) await connection.query('SELECT RELEASE_LOCK(?)', [LOCK]);
    connection.release();
  }
}
async function prepare(run: PilotRun) {
  requireCurrentIncremental(run);
  return withLock(async () => {
    const existing = await batchRows(run);
    if (existing.length) return { existing: true, count: existing.length };
    const before = await snapshot();
    const limit = pilotLimit(before.quota.remainingRequests, before.quota.remainingEnrichmentRequests,
      before.quota.firstDaySafetyPause || before.quota.apiBlocked, runLimit(run));
    if (!limit || !process.env.MERCADOPUBLICO_TICKET?.trim()) throw new Error('PILOT_QUOTA_OR_CONFIGURATION');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [pilot] = await connection.query<Row[]>('SELECT estado FROM licitacion_enrichment_pilot WHERE id=1 FOR UPDATE');
      if (!pilot[0] || ['running','paused','blocked_auth'].includes(pilot[0].estado)) throw new Error('OTHER_PILOT_ACTIVE');
      const [candidates] = await connection.query<Row[]>(`SELECT l.codigo_externo FROM licitaciones l
        LEFT JOIN licitacion_enrichment e USING(codigo_externo)
        LEFT JOIN licitacion_enrichment_pilot_items p USING(codigo_externo)
        WHERE l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP())
          AND e.codigo_externo IS NULL AND p.codigo_externo IS NULL
          AND NOT EXISTS(SELECT 1 FROM licitacion_items i WHERE i.codigo_externo=l.codigo_externo)
        ORDER BY l.fecha_cierre IS NULL,l.fecha_cierre ASC,l.codigo_externo LIMIT ?`, [limit]);
      if (!candidates.length) { await connection.rollback(); return { existing: false, count: 0 }; }
      const [ids] = await connection.query<Row[]>('SELECT COALESCE(MAX(lote),0)+1 id FROM licitacion_enrichment_pilot_batches');
      const id = number(ids[0].id);
      const coverage = before.counts.active ? Math.round(before.counts.with_items / before.counts.active * 10000) / 100 : 0;
      await connection.execute(`INSERT INTO licitacion_enrichment_pilot_batches
        (lote,estado,estrategia,cantidad,cobertura_inicial,solicitudes_iniciales,iniciado_at)
        VALUES (?,'controlled','general',?,?,?,UTC_TIMESTAMP())`, [id,candidates.length,coverage,before.quota.totalRequests]);
      for (const candidate of candidates) {
        await connection.execute(`INSERT INTO licitacion_enrichment_pilot_items
          (codigo_externo,lote,estado,consultas_json) VALUES (?,?,'reserved',?)`,
          [candidate.codigo_externo,id,JSON.stringify({ controlledRun: run, before: { counts: before.counts, quota: before.quota } })]);
      }
      await connection.commit();
      return { existing: false, count: candidates.length, before };
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });
}
// Resume only slots proven never executed. Never replay completed or uncertain requests.
async function resume(run: PilotRun) {
  requireCurrentIncremental(run);
  if (run !== 'leasy-quality-loop-v2' && run !== 'leasy-quality-loop-v3' && !isControlled(run)) throw new Error('PILOT_RESUME_NOT_ALLOWED');
  return withLock(async () => {
    const rows = await batchRows(run);
    if (!rows.length) return { count: 0, slots: [] };
    // Interrupted records remain quarantined and are never included in resume slots.
    if (rows.some(row => row.estado === 'running' || (row.estado === 'uncertain' && (row.codigo_error !== 'INTERRUPTED' || !isControlled(run))) || (row.estado === 'failed' && !isControlled(run)))
      || rows.filter(row => row.estado === 'uncertain').length > 3) throw new Error('PILOT_REVIEW_REQUIRED');
    const batch = number(rows[0].lote);
    const slots = rows.flatMap((row, index) => row.estado === 'skipped' && row.codigo_error === 'NOT_EXECUTED' ? [index] : []);
    if (!slots.length) return { count: rows.length, slots };
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [states] = await connection.query<Row[]>('SELECT estado FROM licitacion_enrichment_pilot_batches WHERE lote=? FOR UPDATE', [batch]);
      if (states[0]?.estado !== 'controlled_done') throw new Error('PILOT_NOT_FINISHED');
      await connection.execute("UPDATE licitacion_enrichment_pilot_items SET estado='reserved',codigo_error=NULL,finalizado_at=NULL WHERE lote=? AND estado='skipped' AND codigo_error='NOT_EXECUTED'", [batch]);
      await connection.execute("UPDATE licitacion_enrichment_pilot_batches SET estado='controlled',finalizado_at=NULL WHERE lote=?", [batch]);
      await connection.commit();
      return { count: rows.length, slots };
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });
}
async function step(run: PilotRun, slot: number) {
  requireCurrentIncremental(run);
  return withLock(async () => {
    const row = (await batchRows(run))[slot];
    if (!row) return { state: 'not_reserved', stop: true };
    if (row.batch_estado !== 'controlled' || row.estado !== 'reserved') return { ...safeRow(row), stop: row.estado === 'running' || row.estado === 'uncertain' };
    const code = String(row.codigo_externo);
    const [eligible] = await pool.query<Row[]>(`SELECT l.nombre,JSON_UNQUOTE(JSON_EXTRACT(l.payload_json,'$.Descripcion')) descripcion
      FROM licitaciones l LEFT JOIN licitacion_enrichment e USING(codigo_externo)
      WHERE l.codigo_externo=? AND l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP())
        AND e.codigo_externo IS NULL AND NOT EXISTS(SELECT 1 FROM licitacion_items i WHERE i.codigo_externo=l.codigo_externo)`, [code]);
    const quota = await mercadoPublicoDailyUsage();
    if (!eligible.length || !pilotLimit(quota.remainingRequests,quota.remainingEnrichmentRequests,quota.firstDaySafetyPause || quota.apiBlocked)) {
      await pool.execute("UPDATE licitacion_enrichment_pilot_items SET estado='skipped',codigo_error=? WHERE codigo_externo=?", [eligible.length?'QUOTA_BLOCKED':'NO_LONGER_ELIGIBLE',code]);
      return { code, state: 'skipped', stop: Boolean(eligible.length) };
    }
    // Persist before making the request. A crash leaves the code in running and prevents a retry.
    await pool.execute("UPDATE licitacion_enrichment_pilot_items SET estado='running',iniciado_at=UTC_TIMESTAMP() WHERE codigo_externo=? AND estado='reserved'", [code]);
    await pool.execute("INSERT INTO licitacion_enrichment (codigo_externo,estado,intentos,started_at) VALUES (?,'running',1,UTC_TIMESTAMP())", [code]);
    const started = Date.now();
    try {
      const detail = await getByCode(code,'enrichment',{ singleAttempt: true });
      if (detail.CodigoExterno !== code || !officialItemsKnown(detail)) throw new Error('SOURCE_ITEMS_UNKNOWN');
      const expected = expectedPilotItems(detail);
      if (expected.length !== listItems(detail).length) throw new Error('SOURCE_ITEMS_UNUSABLE');
      const total = await storeDetail(code,detail,true);
      const [stored] = await pool.query<(Row & StoredItem)[]>('SELECT item_index,nombre,descripcion,categoria,search_text FROM licitacion_items WHERE codigo_externo=? ORDER BY item_index', [code]);
      if (!samePilotItems(expected,stored)) throw new Error('INDEX_MISMATCH');
      const product = expected.find(item => item.nombre)?.nombre;
      const title = String(eligible[0].nombre ?? '');
      const description = String(eligible[0].descripcion ?? '');
      const scoreBefore = product ? scoreCatalogMatch({nombre:product},title,description,'')?.score ?? null : null;
      const scoreAfter = product ? scoreCatalogMatch({nombre:product},String(detail.Nombre ?? title),String(detail.Descripcion ?? description),stored.map(i=>i.search_text).join(' '))?.score ?? null : null;
      const evidence = { officialCodeMatches: true, indexedFieldsMatch: true, officialSearchableItems: expected.length,
        officialRows: listItems(detail).length, syntheticCatalogScoreBefore: scoreBefore, syntheticCatalogScoreAfter: scoreAfter };
      await pool.execute(`UPDATE licitacion_enrichment_pilot_items SET estado=?,partidas_despues=?,partidas_nuevas=?,
        finalizado_at=UTC_TIMESTAMP(),duracion_ms=?,consultas_json=JSON_SET(consultas_json,'$.evidence',CAST(? AS JSON))
        WHERE codigo_externo=?`, [total?'completed':'empty',total,total,Date.now()-started,JSON.stringify(evidence),code]);
      return { code, state: total?'completed':'empty', indexed: total, evidence, stop: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const status = error && typeof error === 'object' && 'status' in error ? number(error.status) : 0;
      const failure = ['SOURCE_ITEMS_UNKNOWN','SOURCE_ITEMS_UNUSABLE','INDEX_MISMATCH','ITEMS_ALREADY_PRESENT'].includes(message) ? message : status ? 'HTTP_'+status : 'API_ERROR';
      await pool.execute("UPDATE licitacion_enrichment SET estado='failed',ultimo_error=?,intentos=4,proximo_reintento=NULL,finished_at=UTC_TIMESTAMP() WHERE codigo_externo=?", [failure,code]);
      await pool.execute("UPDATE licitacion_enrichment_pilot_items SET estado='failed',codigo_error=?,finalizado_at=UTC_TIMESTAMP(),duracion_ms=? WHERE codigo_externo=?", [failure,Date.now()-started,code]);
      return { code, state: 'failed', error: failure, stop: status === 401 || status === 403 || status === 429 || failure === 'HTTP_503' };
    }
  });
}
async function finish(run: PilotRun) {
  return withLock(async () => {
    const rows = await batchRows(run);
    if (!rows.length) return { rows: [], after: await snapshot() };
    const batch = number(rows[0].lote);
    await pool.execute("UPDATE licitacion_enrichment_pilot_items SET estado='skipped',codigo_error='NOT_EXECUTED',finalizado_at=UTC_TIMESTAMP() WHERE lote=? AND estado='reserved'", [batch]);
    await pool.execute("UPDATE licitacion_enrichment_pilot_items SET estado='uncertain',codigo_error='INTERRUPTED',finalizado_at=UTC_TIMESTAMP() WHERE lote=? AND estado='running'", [batch]);
    // Keep interrupted requests quarantined. Abandoned enrichment rows must never be retried.
    await pool.execute(`UPDATE licitacion_enrichment e JOIN licitacion_enrichment_pilot_items p USING(codigo_externo)
      SET e.estado='failed',e.ultimo_error='INTERRUPTED',e.proximo_reintento=NULL,e.intentos=4,e.finished_at=UTC_TIMESTAMP()
      WHERE p.lote=? AND p.estado='uncertain' AND p.codigo_error='INTERRUPTED' AND e.estado='running'`, [batch]);
    const after = await snapshot();
    const [metrics] = await pool.query<Row[]>('SELECT detail_requests FROM mercado_publico_metrics WHERE id=1');
    const coverage = after.counts.active ? Math.round(after.counts.with_items / after.counts.active * 10000) / 100 : 0;
    await pool.execute(`UPDATE licitacion_enrichment_pilot_batches SET estado='controlled_done',cobertura_final=?,
      solicitudes_finales=?,finalizado_at=UTC_TIMESTAMP(),duracion_ms=TIMESTAMPDIFF(MICROSECOND,iniciado_at,UTC_TIMESTAMP()) DIV 1000
      WHERE lote=? AND estado='controlled'`, [coverage,number(metrics[0]?.detail_requests),batch]);
    return { batch, after, rows: (await batchRows(run)).map(safeRow) };
  });
}
async function searchSample(run: PilotRun) {
  const rows = await batchRows(run);
  const first = rows.find(r => r.estado === 'completed');
  if (!first) return { available: false };
  const [items] = await pool.query<Row[]>('SELECT nombre FROM licitacion_items WHERE codigo_externo=? AND nombre IS NOT NULL ORDER BY item_index LIMIT 1', [first.codigo_externo]);
  const query = String(items[0]?.nombre ?? '').trim().slice(0,150);
  if (query.length < 2) return { available: false };
  const result = await searchListings({query,page:1,pageSize:50,states:[5]}, {readOnly:true,useGroq:false,bypassCache:true});
  const exact = await searchListings({query:String(first.codigo_externo),page:1,pageSize:1,states:[5]}, {readOnly:true,useGroq:false,bypassCache:true});
  return { available: true, code: first.codigo_externo, query, total: result.total,
    exactCodeFound: exact.items.some((item: { codigo_externo: string }) => item.codigo_externo === first.codigo_externo),
    inFirstPage: result.items.some((item: { codigo_externo: string }) => item.codigo_externo === first.codigo_externo) };
}
async function auditActiveEnrichment() {
  let groups: {state:string;error:string;count:number}[] = [];
  let running: {code:string;startedAt:unknown;pilotState:unknown;interrupted:boolean}[] = [];
  const unavailable: string[] = [];
  try {
    const [rows] = await pool.query<Row[]>(`SELECT e.estado,e.ultimo_error,COUNT(*) total
      FROM licitacion_enrichment e JOIN licitaciones l ON l.codigo_externo=e.codigo_externo
      WHERE l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP())
        AND e.estado IN ('failed','running') GROUP BY e.estado,e.ultimo_error`);
    groups = rows.map(r => {
      const raw = String(r.ultimo_error ?? '');
      const error = /^HTTP_[0-9]{3}$/.test(raw) || ['API_ERROR','INTERRUPTED'].includes(raw) ? raw : 'OTHER';
      return {state:String(r.estado),error,count:number(r.total)};
    });
  } catch { unavailable.push('groups'); }
  try {
    const [rows] = await pool.query<Row[]>(`SELECT e.codigo_externo,e.started_at,
      p.estado pilot_state,p.codigo_error pilot_error
      FROM licitacion_enrichment e JOIN licitaciones l ON l.codigo_externo=e.codigo_externo
      LEFT JOIN licitacion_enrichment_pilot_items p ON p.codigo_externo=e.codigo_externo
      WHERE l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP())
        AND e.estado='running' ORDER BY e.started_at LIMIT 20`);
    running = rows.map(r=>({code:String(r.codigo_externo),startedAt:r.started_at,
      pilotState:r.pilot_state ?? null,interrupted:r.pilot_error === 'INTERRUPTED'}));
  } catch { unavailable.push('running'); }
  return { groups,running,unavailable };
}
export async function controlledDataPilot(action: 'inspect'|'prepare'|'resume'|'step'|'finish'|'search'|'start'|'status'|'audit', slot?: number, run: PilotRun = DEFAULT_RUN) {
  if (action === 'audit') return auditActiveEnrichment();
  if (action === 'inspect') return { ...await snapshot(), rows: (await batchRows(run)).map(safeRow) };
  if (action === 'prepare') return prepare(run);
  if (action === 'resume') return resume(run);
  if (action === 'status') {
    if (slot == null || !Number.isInteger(slot) || slot < 0 || slot >= runLimit(run)) throw new Error('INVALID_SLOT');
    const row = (await batchRows(run))[slot];
    return row ? safeRow(row) : { state:'not_reserved' };
  }
  if (action === 'start') {
    if (slot == null || !Number.isInteger(slot) || slot < 0 || slot >= runLimit(run)) throw new Error('INVALID_SLOT');
    void step(run, slot).catch(() => console.error('Controlled pilot background step failed'));
    return { accepted:true };
  }
  if (action === 'step') {
    if (slot == null || !Number.isInteger(slot) || slot < 0 || slot >= runLimit(run)) throw new Error('INVALID_SLOT');
    return step(run, slot);
  }
  if (action === 'finish') return finish(run);
  return searchSample(run);
}
