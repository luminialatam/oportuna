import pool from './db.js';
import { getCompanyMatches } from './companyService.js';
import { runWithCompanyContext } from './companyRequestContext.js';

type MatchMetrics = { candidatesEvaluated: number; total: number; evaluation: { durationMs: number } };
type Dependencies = {
  selectCompany: () => Promise<number | null>;
  match: (companyId: number) => Promise<MatchMetrics>;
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
};

/** Runs the real matcher for at most one enabled company. Never writes matches or sends mail. */
export async function checkProactiveReadOnly(deps: Dependencies = productionDependencies) {
  const started = Date.now();
  let stage: 'select' | 'match' = 'select';
  try {
    const companyId = await deps.selectCompany();
    if (companyId === null) return { ok: true, status: 'no_enabled_company' as const, durationMs: Date.now() - started };
    stage = 'match';
    const result = await deps.match(companyId);
    return {
      ok: true, status: 'checked' as const, durationMs: Date.now() - started,
      candidatesEvaluated: result.candidatesEvaluated, matches: result.total, matchDurationMs: result.evaluation.durationMs,
    };
  } catch (error) {
    const deadline = error instanceof Error && error.message.includes('superó el límite de 30 segundos');
    return { ok: false, status: 'failed' as const, stage, code: deadline ? 'MATCH_DEADLINE' : 'INTERNAL', durationMs: Date.now() - started };
  }
}
