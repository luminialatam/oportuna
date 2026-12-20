import pool from './db.js';
import { getCompanyMatches } from './companyService.js';
import { runWithCompanyContext } from './companyRequestContext.js';

type MatchItem = { codigo_externo?: unknown; fecha_publicacion?: unknown };
type MatchMetrics = { candidatesEvaluated: number; total: number; evaluation: { durationMs: number }; items?: MatchItem[] };

/** Mirrors the scheduled save window without exposing listing or company identifiers. */
export function summarizeProactiveSelection(items: MatchItem[], storedCodes: Set<string>, lastCheckedAt: string | null) {
  const cutoff = lastCheckedAt ? new Date(lastCheckedAt) : null;
  const boundary = cutoff && Number.isFinite(cutoff.getTime())
    ? Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth(), cutoff.getUTCDate()) : null;
  const counts = { alreadyStored: 0, outsideWindow: 0, missingPublicationDate: 0, eligibleNotStored: 0, missingCode: 0 };
  const seen = new Set<string>();
  for (const item of items) {
    const code = String(item.codigo_externo ?? '').trim();
    if (!code) { counts.missingCode++; continue; }
    if (seen.has(code)) continue;
    seen.add(code);
    if (storedCodes.has(code)) { counts.alreadyStored++; continue; }
    const published = item.fecha_publicacion instanceof Date ? item.fecha_publicacion : new Date(String(item.fecha_publicacion ?? ''));
    if (boundary !== null && !Number.isFinite(published.getTime())) { counts.missingPublicationDate++; continue; }
    if (boundary !== null && published.getTime() < boundary) { counts.outsideWindow++; continue; }
    counts.eligibleNotStored++;
  }
  return counts;
}
type LockProbe = { status: 'ok' | 'busy' | 'failed'; operation: 'connection' | 'acquire' | 'release'; code?: string };
const safeDbCode = (error: unknown) => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^(ER_[A-Z0-9_]{1,45}|ECONN[A-Z]{1,30}|ETIMEDOUT|PROTOCOL_[A-Z_]{1,40})$/.test(code) ? code : 'INTERNAL';
};

/** Briefly acquires the same advisory lock with zero wait, and always releases or destroys the connection. */
export async function probeProactiveLock(getConnection = () => pool.getConnection()): Promise<LockProbe> {
  let connection: Awaited<ReturnType<typeof pool.getConnection>> | undefined;
  let operation: LockProbe['operation'] = 'connection';
  let reusable = false;
  try {
    connection = await getConnection();
    operation = 'acquire';
    const [rows] = await connection.query<any[]>("SELECT GET_LOCK('oportuna_proactive_search',0) acquired");
    if (rows[0]?.acquired == null) return { status: 'failed', operation, code: 'NULL_RESULT' };
    if (Number(rows[0]?.acquired) !== 1) { reusable = true; return { status: 'busy', operation }; }
    operation = 'release';
    const [released] = await connection.query<any[]>("SELECT RELEASE_LOCK('oportuna_proactive_search') released");
    if (Number(released[0]?.released) !== 1) return { status: 'failed', operation, code: 'INTERNAL' };
    reusable = true;
    return { status: 'ok', operation };
  } catch (error) {
    return { status: 'failed', operation, code: safeDbCode(error) };
  } finally {
    if (connection) { if (reusable) connection.release(); else connection.destroy(); }
  }
}
const allowedErrorCodes = ['PROACTIVE_MATCH_FAILED','PROACTIVE_SAVE_FAILED','PROACTIVE_QUEUE_FAILED','PROACTIVE_DELIVERY_FAILED','PROACTIVE_LOCK_FAILED','PROACTIVE_DUE_FAILED','PROACTIVE_CLAIM_FAILED','PROACTIVE_RECOVERY_FAILED','SEARCH_FAILED'] as const;
export function safeProactiveErrorCode(value: unknown) {
  if (!value) return null;
  return allowedErrorCodes.find(code => code === value) ?? 'OTHER';
}
type Persistence = { storedMatches: number; recentMatches: number; lastCheckedAt: string | null; hasError: boolean; errorCode: string | null; lock: LockProbe };
type Dependencies = {
  selectCompany: () => Promise<number | null>;
  match: (companyId: number) => Promise<MatchMetrics>;
  persistence: (companyId: number) => Promise<Persistence>;
  selection?: (companyId: number, items: MatchItem[], cutoff: string | null) => Promise<ReturnType<typeof summarizeProactiveSelection>>;
};

const productionDependencies: Dependencies = {
  async selectCompany() {
    const [rows] = await pool.query<any[]>(`SELECT company_id FROM company_proactive_search_preferences
      WHERE enabled=1 ORDER BY last_checked_at IS NOT NULL,last_checked_at,company_id LIMIT 1`);
    return rows.length ? Number(rows[0].company_id) : null;
  },
  async match(companyId) {
    return runWithCompanyContext({ userId: 0, companyId, role: 'admin', platformRole: 'user' },
      () => getCompanyMatches({ includeAllItems: true }));
  },
  async selection(companyId, items, cutoff) {
    const codes = [...new Set(items.map(item => String(item.codigo_externo ?? '').trim()).filter(Boolean))];
    const stored = new Set<string>();
    for (let offset = 0; offset < codes.length; offset += 100) {
      const batch = codes.slice(offset, offset + 100);
      const [rows] = await pool.query<any[]>(`SELECT listing_code FROM company_proactive_matches
        WHERE company_id=? AND listing_code IN (${batch.map(() => '?').join(',')})`, [companyId, ...batch]);
      for (const row of rows) stored.add(String(row.listing_code));
    }
    return summarizeProactiveSelection(items, stored, cutoff);
  },
  async persistence(companyId) {
    const [[preferences], [counts]] = await Promise.all([
      pool.query<any[]>(`SELECT DATE_FORMAT(last_checked_at,'%Y-%m-%dT%H:%i:%sZ') lastCheckedAt,
        last_error_code lastError FROM company_proactive_search_preferences WHERE company_id=?`, [companyId]),
      pool.query<any[]>(`SELECT COUNT(*) storedMatches,
        COALESCE(SUM(created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)),0) recentMatches
        FROM company_proactive_matches WHERE company_id=?`, [companyId]),
    ]);
    return { storedMatches: Number(counts[0]?.storedMatches ?? 0), recentMatches: Number(counts[0]?.recentMatches ?? 0),
      lastCheckedAt: preferences[0]?.lastCheckedAt ?? null, hasError: Boolean(preferences[0]?.lastError),
      errorCode: safeProactiveErrorCode(preferences[0]?.lastError), lock: await probeProactiveLock() };
  },
};

/** Runs the real matcher for at most one enabled company. Never writes matches or sends mail. */
export async function checkProactiveReadOnly(deps: Dependencies = productionDependencies) {
  const started = Date.now();
  let stage: 'select' | 'match' | 'persistence' = 'select';
  try {
    const companyId = await deps.selectCompany();
    if (companyId === null) return { ok: true, status: 'no_enabled_company' as const, durationMs: Date.now() - started };
    stage = 'match';
    const result = await deps.match(companyId);
    stage = 'persistence';
    const persistence = await deps.persistence(companyId);
    const selection = deps.selection && result.items ? await deps.selection(companyId, result.items, persistence.lastCheckedAt) : undefined;
    return {
      ok: true, status: 'checked' as const, durationMs: Date.now() - started,
      candidatesEvaluated: result.candidatesEvaluated, matches: result.total, matchDurationMs: result.evaluation.durationMs,
      persistence, ...(selection ? { selection } : {}),
    };
  } catch (error) {
    const deadline = error instanceof Error && error.message.includes('superó el límite de 30 segundos');
    return { ok: false, status: 'failed' as const, stage, code: deadline ? 'MATCH_DEADLINE' : 'INTERNAL', durationMs: Date.now() - started };
  }
}
