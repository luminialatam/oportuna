import pool from './db.js';

export const MERCADO_PUBLICO_DAILY_LIMIT = 10_000;
export const MERCADO_PUBLICO_ENRICHMENT_DAILY_LIMIT = 8_000;
export type MercadoPublicoRequestSource = 'sync' | 'detail' | 'enrichment';

const timezone = 'America/Santiago';
const dateKey = (date: Date) => new Intl.DateTimeFormat('en-CA', {
  timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(date);

export class MercadoPublicoDailyQuotaError extends Error {
  readonly status = 429;
  readonly code = 'DAILY_QUOTA_EXHAUSTED';
  readonly permanent = false;

  constructor(readonly source: MercadoPublicoRequestSource, readonly retryAt: Date) {
    super('Se alcanzó el presupuesto diario de consultas a Mercado Público.');
  }
}

export class MercadoPublicoCredentialBlockedError extends Error {
  readonly status = 503;
  readonly code = 'OFFICIAL_API_CREDENTIALS_BLOCKED';
  readonly permanent = false;

  constructor(readonly retryAt: Date) {
    super('Las consultas oficiales están pausadas hasta el próximo día de Chile.');
  }
}

/** First instant whose Chilean calendar date is after the supplied date. */
export function nextChileDayStart(now: Date): Date {
  const currentDay = dateKey(now);
  let low = now.getTime();
  let high = low + 36 * 60 * 60_000;
  while (dateKey(new Date(high)) === currentDay) high += 12 * 60 * 60_000;
  while (high - low > 1_000) {
    const middle = Math.floor((low + high) / 2);
    if (dateKey(new Date(middle)) === currentDay) low = middle;
    else high = middle;
  }
  return new Date(high);
}

export function chileanQuotaDay(now: Date): string {
  return dateKey(now);
}

function dbDate(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string') return value.slice(0, 10);
  return null;
}

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (typeof value !== 'string') return null;
  const parsed = new Date(value.replace(' ', 'T') + (value.includes('Z') ? '' : 'Z'));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export async function reserveMercadoPublicoRequest(source: MercadoPublicoRequestSource, now = new Date()) {
  const today = chileanQuotaDay(now);
  const connection = await pool.getConnection();
  let exhausted = false;
  let bootstrapGuard = false;
  let usage = { total: 0, enrichment: 0, sync: 0, detail: 0 };
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<any[]>(
    'SELECT chile_date, total_requests, enrichment_requests, sync_requests, user_requests, bootstrap_guard, created_at, api_blocked_date FROM mercado_publico_daily_quota WHERE id=1 FOR UPDATE',
    );
    const row = rows[0];
    if (!row) throw new Error('Mercado Público daily quota state is unavailable.');

    const storedDay = dbDate(row.chile_date);
    let total = Number(row.total_requests) || 0;
    let enrichment = Number(row.enrichment_requests) || 0;
    let sync = Number(row.sync_requests) || 0;
    let detail = Number(row.user_requests) || 0;
    bootstrapGuard = Boolean(Number(row.bootstrap_guard));

    if (dbDate(row.api_blocked_date) === today) {
      await connection.commit();
      throw new MercadoPublicoCredentialBlockedError(nextChileDayStart(now));
    }

    if (storedDay !== today) {
      total = 0; enrichment = 0; sync = 0; detail = 0; bootstrapGuard = false;
      if (!storedDay && chileanQuotaDay(asDate(row.created_at) ?? now) === today) {
        // The API may already have been used earlier on the migration day. Fail closed
        // until the next Chilean day instead of pretending those requests were zero.
        total = MERCADO_PUBLICO_DAILY_LIMIT;
        bootstrapGuard = true;
      }
      await connection.execute(
        `UPDATE mercado_publico_daily_quota SET chile_date=?,total_requests=?,enrichment_requests=0,
           sync_requests=0,user_requests=0,bootstrap_guard=? WHERE id=1`,
        [today, total, bootstrapGuard ? 1 : 0],
      );
    }

    exhausted = bootstrapGuard || total >= MERCADO_PUBLICO_DAILY_LIMIT
      || (source === 'enrichment' && enrichment >= MERCADO_PUBLICO_ENRICHMENT_DAILY_LIMIT);

    if (!exhausted) {
      total++;
      if (source === 'enrichment') enrichment++;
      else if (source === 'sync') sync++;
      else detail++;
      await connection.execute(
        `UPDATE mercado_publico_daily_quota SET total_requests=?,enrichment_requests=?,sync_requests=?,user_requests=? WHERE id=1`,
        [total, enrichment, sync, detail],
      );
    }
    await connection.commit();
    usage = { total, enrichment, sync, detail };
  } catch (error) {
    try { await connection.rollback(); } catch { /* no transaction remains */ }
    throw error;
  } finally {
    connection.release();
  }

  if (exhausted) throw new MercadoPublicoDailyQuotaError(source, nextChileDayStart(now));
  return {
    chileDate: today,
    totalRequests: usage.total,
    enrichmentRequests: usage.enrichment,
    syncRequests: usage.sync,
    userRequests: usage.detail,
    remainingRequests: Math.max(0, MERCADO_PUBLICO_DAILY_LIMIT - usage.total),
    remainingEnrichmentRequests: Math.max(0, MERCADO_PUBLICO_ENRICHMENT_DAILY_LIMIT - usage.enrichment),
    bootstrapGuard: false,
  };
}

export async function mercadoPublicoDailyUsage(now = new Date()) {
  const today = chileanQuotaDay(now);
  const [rows] = await pool.query<any[]>(
    'SELECT chile_date, total_requests, enrichment_requests, sync_requests, user_requests, bootstrap_guard, created_at, api_blocked_date, api_block_reason FROM mercado_publico_daily_quota WHERE id=1',
  );
  const row = rows[0];
  if (!row || dbDate(row.chile_date) !== today) {
    const createdAt = row ? asDate(row.created_at) : null;
    const firstDayGuard = Boolean(createdAt && chileanQuotaDay(createdAt) === today);
    return {
      chileDate: today, totalRequests: firstDayGuard ? null : 0,
      enrichmentRequests: firstDayGuard ? null : 0, syncRequests: firstDayGuard ? null : 0,
      userRequests: firstDayGuard ? null : 0, dailyLimit: MERCADO_PUBLICO_DAILY_LIMIT,
      enrichmentLimit: MERCADO_PUBLICO_ENRICHMENT_DAILY_LIMIT,
      remainingRequests: firstDayGuard ? 0 : MERCADO_PUBLICO_DAILY_LIMIT,
      remainingEnrichmentRequests: firstDayGuard ? 0 : MERCADO_PUBLICO_ENRICHMENT_DAILY_LIMIT,
      firstDaySafetyPause: firstDayGuard,
      apiBlocked: Boolean(row && dbDate(row.api_blocked_date) === today),
      apiBlockReason: row && dbDate(row.api_blocked_date) === today ? row.api_block_reason : null,
    };
  }
  const total = Number(row.total_requests) || 0;
  const enrichment = Number(row.enrichment_requests) || 0;
  const guarded = Boolean(Number(row.bootstrap_guard));
  return {
    chileDate: today, totalRequests: guarded ? null : total,
    enrichmentRequests: guarded ? null : enrichment,
    syncRequests: guarded ? null : Number(row.sync_requests) || 0,
    userRequests: guarded ? null : Number(row.user_requests) || 0,
    dailyLimit: MERCADO_PUBLICO_DAILY_LIMIT,
    enrichmentLimit: MERCADO_PUBLICO_ENRICHMENT_DAILY_LIMIT,
    remainingRequests: guarded ? 0 : Math.max(0, MERCADO_PUBLICO_DAILY_LIMIT - total),
    remainingEnrichmentRequests: guarded ? 0 : Math.max(0, MERCADO_PUBLICO_ENRICHMENT_DAILY_LIMIT - enrichment),
    firstDaySafetyPause: guarded,
    apiBlocked: dbDate(row.api_blocked_date) === today,
    apiBlockReason: dbDate(row.api_blocked_date) === today ? row.api_block_reason : null,
  };
}

export async function blockMercadoPublicoForDay(reason: 'unauthorized' | 'forbidden', now = new Date()) {
  await pool.execute(
    'UPDATE mercado_publico_daily_quota SET api_blocked_date=?,api_block_reason=? WHERE id=1',
    [chileanQuotaDay(now), reason],
  );
}
