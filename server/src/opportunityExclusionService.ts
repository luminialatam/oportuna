import pool from './db.js';
import { currentCompanyContext } from './companyRequestContext.js';
import { clearCompanyMatchCache } from './companyService.js';

function activeContext() {
  const context = currentCompanyContext();
  if (!context?.companyId || !context.userId) throw new Error('Selecciona una empresa activa.');
  return { companyId: context.companyId, userId: context.userId };
}

export async function excludeCompanyOpportunity(code: string, reason: string | null) {
  const { companyId, userId } = activeContext();
  const [listings] = await pool.query<any[]>('SELECT codigo_externo FROM licitaciones WHERE codigo_externo=? LIMIT 1', [code]);
  if (!listings.length) return false;
  await pool.execute(`INSERT INTO company_opportunity_exclusions(company_id,listing_code,reason,created_by_user_id)
    VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE reason=COALESCE(VALUES(reason),reason)`, [companyId, code, reason, userId]);
  clearCompanyMatchCache();
  return true;
}

export async function listCompanyOpportunityExclusions() {
  const { companyId } = activeContext();
  const [rows] = await pool.query<any[]>(`SELECT e.listing_code code,e.reason,e.created_at createdAt,l.nombre title
    FROM company_opportunity_exclusions e LEFT JOIN licitaciones l ON l.codigo_externo=e.listing_code
    WHERE e.company_id=? ORDER BY e.created_at DESC LIMIT 500`, [companyId]);
  return rows;
}

export async function restoreCompanyOpportunity(code: string) {
  const { companyId } = activeContext();
  const [result] = await pool.execute<any>('DELETE FROM company_opportunity_exclusions WHERE company_id=? AND listing_code=?', [companyId, code]);
  if (Number(result.affectedRows)) clearCompanyMatchCache();
  return Number(result.affectedRows) > 0;
}
