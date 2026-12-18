import pool from './db.js';
import { getCompanyMatches } from './companyService.js';
import { runWithCompanyContext } from './companyRequestContext.js';

type MatchMetrics = { candidatesEvaluated: number; total: number; evaluation: { durationMs: number } };
const allowedErrorCodes = ['PROACTIVE_MATCH_FAILED','PROACTIVE_SAVE_FAILED','PROACTIVE_QUEUE_FAILED','PROACTIVE_DELIVERY_FAILED','PROACTIVE_LOCK_FAILED','PROACTIVE_DUE_FAILED','PROACTIVE_CLAIM_FAILED','PROACTIVE_RECOVERY_FAILED','SEARCH_FAILED'] as const;
export function safeProactiveErrorCode(value: unknown) {
  if (!value) return null;
  return allowedErrorCodes.find(code => code === value) ?? 'OTHER';
}
type Persistence = { storedMatches: number; recentMatches: number; lastCheckedAt: string | null; hasError: boolean; errorCode: string | null };
type Dependencies = {
  selectCompany: () => Promise<number | null>;
  match: (companyId: number) => Promise<MatchMetrics>;
  persistence: (companyId: number) => Promise<Persistence>;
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
      errorCode: safeProactiveErrorCode(preferences[0]?.lastError) };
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
    return {
      ok: true, status: 'checked' as const, durationMs: Date.now() - started,
      candidatesEvaluated: result.candidatesEvaluated, matches: result.total, matchDurationMs: result.evaluation.durationMs,
      persistence,
    };
  } catch (error) {
    const deadline = error instanceof Error && error.message.includes('superó el límite de 30 segundos');
    return { ok: false, status: 'failed' as const, stage, code: deadline ? 'MATCH_DEADLINE' : 'INTERNAL', durationMs: Date.now() - started };
  }
}
