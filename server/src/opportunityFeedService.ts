import { pagination } from './pagination.js';
import pool from './db.js';
import { currentCompanyContext } from './companyRequestContext.js';
import { getCompanyMatches } from './companyService.js';
import { planCatalog, isPlanId, type PlanId } from './subscriptionService.js';
import { getOpportunityTeam, recordCompanyActivity, saveOpportunityTeam } from './collaborationService.js';

export type OpportunityFeedFilter = 'recommended' | 'unread' | 'discarded';
type ListingCode = { codigo_externo: string };

export function preserveMatchOrder<T extends ListingCode>(orderedMatches: T[], visibleCodes: ReadonlySet<string>): T[] {
  const seen = new Set<string>();
  return orderedMatches.filter(item => {
    const code = String(item.codigo_externo);
    if (!visibleCodes.has(code) || seen.has(code)) return false;
    seen.add(code);
    return true;
  });
}

function currentContext() {
  const context = currentCompanyContext();
  if (!context?.userId || !context.companyId) throw new Error('Selecciona una empresa activa.');
  return { userId: context.userId, companyId: context.companyId };
}

// Bound statement size while avoiding one database round trip per visible match.
export async function writeRecommendationStates(
  companyId: number, userId: number, codes: string[],
  execute: (sql: string, values: (number | string)[]) => Promise<unknown>,
) {
  const batchSize = 100;
  for (let offset = 0; offset < codes.length; offset += batchSize) {
    const batch = codes.slice(offset, offset + batchSize);
    const values = batch.flatMap(code => [companyId, userId, code]);
    await execute(`INSERT INTO company_user_opportunity_states (company_id,user_id,codigo_externo,first_recommended_at)
      VALUES ${batch.map(() => '(?,?,?,UTC_TIMESTAMP())').join(',')}
      ON DUPLICATE KEY UPDATE
      first_recommended_at=IF(first_recommended_at IS NULL OR first_recommended_at<DATE_SUB(UTC_DATE(),INTERVAL WEEKDAY(UTC_DATE()) DAY),UTC_TIMESTAMP(),first_recommended_at)`, values);
  }
}

export async function getDiscardedOpportunityPage(
  db: { query: (sql: string, values?: any[]) => Promise<any> },
  companyId: number, userId: number, page: number, pageSize: number,
) {
  const limit = Math.min(100, Math.max(1, Math.trunc(pageSize) || 50));
  const currentPage = Math.max(1, Math.trunc(page) || 1);
  const from = `FROM company_user_opportunity_states s JOIN licitaciones l ON l.codigo_externo=s.codigo_externo
    WHERE s.company_id=? AND s.user_id=? AND s.dismissed_at IS NOT NULL`;
  const [[counts], [rows]] = await Promise.all([
    db.query(`SELECT COUNT(*) total ${from}`, [companyId, userId]),
    db.query(`SELECT l.codigo_externo,l.nombre,l.codigo_estado,l.fecha_cierre,l.organismo,l.monto_estimado,l.moneda,
      s.read_at readAt,s.dismissed_at dismissedAt,s.first_recommended_at firstRecommendedAt
      ${from} ORDER BY s.dismissed_at DESC,l.codigo_externo ASC LIMIT ? OFFSET ?`, [companyId, userId, limit, (currentPage - 1) * limit]),
  ]);
  const total = Number(counts[0]?.total) || 0;
  return { configured: true, ...pagination(total, currentPage, limit), high: 0, medium: 0, closingSoon: 0, items: rows.map((row: Record<string, unknown>) => ({ ...row, score: 0, level: 'discarded' })) };
}

export async function getOpportunityFeed(filter: OpportunityFeedFilter, page = 1, pageSize = 50) {
  const { userId, companyId } = currentContext();
  if (filter === 'discarded') {
    return getDiscardedOpportunityPage(pool, companyId, userId, page, pageSize);
  }

  const matchStarted = Date.now();
  const matches = await getCompanyMatches({ includeAllItems: true });
  const matchMs = Date.now() - matchStarted;
  if (matchMs > 2000) console.warn(`[opportunity-feed] phase=match duration_ms=${matchMs}`);
  if (!matches.configured) return { ...matches, items: [] };
  const transactionStarted = Date.now();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Serializes weekly recommendation assignment and plan changes for this company.
    let [subscription] = await connection.query<any[]>('SELECT plan FROM company_subscriptions WHERE company_id=? FOR UPDATE', [companyId]);
    if (!subscription.length) {
      await connection.execute("INSERT IGNORE INTO company_subscriptions (company_id,plan) VALUES (?,'crece')", [companyId]);
      [subscription] = await connection.query<any[]>('SELECT plan FROM company_subscriptions WHERE company_id=? FOR UPDATE', [companyId]);
    }
    const planId: PlanId = isPlanId(subscription[0]?.plan) ? subscription[0].plan as PlanId : 'crece';
    const plan = planCatalog[planId];
    const [alreadyShownRows] = await connection.query<any[]>(`SELECT DISTINCT codigo_externo FROM company_user_opportunity_states
      WHERE company_id=? AND first_recommended_at>=DATE_SUB(UTC_DATE(),INTERVAL WEEKDAY(UTC_DATE()) DAY)`, [companyId]);
    const alreadyShown = new Set<string>(alreadyShownRows.map(row => String(row.codigo_externo)));
    const [userStates] = await connection.query<any[]>(`SELECT codigo_externo,read_at readAt,dismissed_at dismissedAt,first_recommended_at firstRecommendedAt, (first_recommended_at>=DATE_SUB(UTC_DATE(),INTERVAL WEEKDAY(UTC_DATE()) DAY)) recommendedThisWeek
      FROM company_user_opportunity_states WHERE company_id=? AND user_id=?`, [companyId, userId]);
    const stateByCode = new Map<string, any>(userStates.map(row => [String(row.codigo_externo), row]));
    const maxWeekly = plan.recommendationsWeekly;
    const eligible = matches.items.filter((item: any) => !stateByCode.get(String(item.codigo_externo))?.dismissedAt);
    const remaining = maxWeekly === null ? eligible.length : Math.max(0, maxWeekly - alreadyShown.size);
    const shownThisWeek = eligible.filter((item: any) => alreadyShown.has(String(item.codigo_externo)));
    const newCandidates = eligible.filter((item: any) => !alreadyShown.has(String(item.codigo_externo)));
    const newlyShown = newCandidates.slice(0, remaining);
    const visible = [...shownThisWeek, ...newlyShown];
    const codes = visible.map((item: any) => String(item.codigo_externo));
    await writeRecommendationStates(companyId, userId, visible.filter((item: any) => !stateByCode.get(String(item.codigo_externo))?.recommendedThisWeek).map((item: any) => String(item.codigo_externo)), (sql, values) => connection.execute(sql, values));
    const statesByCode = new Map<string, any>();
    if (codes.length) {
      const [states] = await connection.query<any[]>(`SELECT codigo_externo,read_at readAt,dismissed_at dismissedAt,first_recommended_at firstRecommendedAt
        FROM company_user_opportunity_states WHERE company_id=? AND user_id=? AND codigo_externo IN (${codes.map(() => '?').join(',')})`, [companyId, userId, ...codes]);
      for (const state of states) statesByCode.set(String(state.codigo_externo), state);
    }
    await connection.commit();
    const visibleCodes = new Set(visible.map((item: any) => String(item.codigo_externo)));
    // Keep the scoring engine's global relevance ordering while preserving the weekly quota.
    const globallyOrderedVisible = preserveMatchOrder(eligible, visibleCodes);
    const trackingByCode = new Map<string, any>();
    if (codes.length) {
      const [trackedRows] = await connection.query<any[]>(`SELECT id trackingId,codigo_externo,created_at trackingCreatedAt,estado trackingState
        FROM company_opportunity_tracking WHERE company_id=? AND codigo_externo IN (${codes.map(() => '?').join(',')})`, [companyId, ...codes]);
      for (const tracked of trackedRows) trackingByCode.set(String(tracked.codigo_externo), tracked);
    }
    const items = globallyOrderedVisible.map((item: any) => ({ ...item, ...(statesByCode.get(String(item.codigo_externo)) ?? {}), ...(trackingByCode.get(String(item.codigo_externo)) ?? {}) }))
      .filter((item: any) => !item.dismissedAt && (filter !== 'unread' || !item.readAt));
    return { ...matches, total: items.length, items };
  } catch (error) { await connection.rollback(); throw error; }
  finally {
    connection.release();
    const duration = Date.now() - transactionStarted;
    if (duration > 2000) console.warn(`[opportunity-feed] phase=state_write duration_ms=${duration}`);
  }
}

export async function markOpportunityRead(code: string) {
  const { userId, companyId } = currentContext();
  const [listings] = await pool.query<any[]>('SELECT codigo_externo FROM licitaciones WHERE codigo_externo=? LIMIT 1', [code]);
  if (!listings.length) return false;
  const [result] = await pool.execute<any>(`INSERT INTO company_user_opportunity_states (company_id,user_id,codigo_externo,read_at)
    VALUES (?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE read_at=COALESCE(read_at,UTC_TIMESTAMP())`, [companyId, userId, code]);
  if (Number(result.affectedRows) > 0) await recordCompanyActivity(code, 'marked_read', 'Se marcó la oportunidad como leída.');
  return true;
}

export async function dismissOpportunity(code: string) {
  const { userId, companyId } = currentContext();
  const [listings] = await pool.query<any[]>('SELECT codigo_externo FROM licitaciones WHERE codigo_externo=? LIMIT 1', [code]);
  if (!listings.length) return false;
  const [result] = await pool.execute<any>(`INSERT INTO company_user_opportunity_states (company_id,user_id,codigo_externo,dismissed_at)
    VALUES (?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE dismissed_at=UTC_TIMESTAMP()`, [companyId, userId, code]);
  if (Number(result.affectedRows) > 0) await recordCompanyActivity(code, 'opportunity_discarded', 'Se descartó la oportunidad.');
  return true;
}

export async function restoreOpportunity(code: string) {
  const { userId, companyId } = currentContext();
  const [result] = await pool.execute<any>('UPDATE company_user_opportunity_states SET dismissed_at=NULL WHERE company_id=? AND user_id=? AND codigo_externo=? AND dismissed_at IS NOT NULL', [companyId, userId, code]);
  if (Number(result.affectedRows) > 0) await recordCompanyActivity(code, 'opportunity_restored', 'Se recuperó la oportunidad descartada.');
  return Number(result.affectedRows) > 0;
}

export async function bulkOpportunityAction(input: { codes: string[]; action: 'read' | 'discard' | 'restore' | 'assign'; assignedUserId?: number | null }) {
  const results: Array<{ code: string; ok: boolean; error?: string }> = [];
  for (const code of input.codes) {
    try {
      let ok = false;
      if (input.action === 'read') ok = await markOpportunityRead(code);
      else if (input.action === 'discard') ok = await dismissOpportunity(code);
      else if (input.action === 'restore') ok = await restoreOpportunity(code);
      else {
        const team = await getOpportunityTeam(code);
        const saved = await saveOpportunityTeam(code, { assignedUserId: input.assignedUserId ?? null, participantIds: team.participants.map(person => person.id) });
        ok = saved !== null;
      }
      results.push(ok ? { code, ok } : { code, ok: false, error: 'La oportunidad no está disponible o el estado ya cambió.' });
    } catch (error) { results.push({ code, ok: false, error: error instanceof Error ? error.message : 'No se pudo aplicar la acción.' }); }
  }
  return { action: input.action, total: results.length, succeeded: results.filter(item => item.ok).length, failed: results.filter(item => !item.ok).length, results };
}
