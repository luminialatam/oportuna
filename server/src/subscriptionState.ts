import type { CanonicalPlanId } from '../../shared/planCatalog.js';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

type QueryConnection = Pick<PoolConnection, 'query'>;
type TrialConnection = Pick<PoolConnection, 'query' | 'execute'>;

export type TrialStartResult = 'started' | 'company-not-found' | 'ineligible' | 'conflict';

export function isMissingBillingSchemaColumn(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'code' in error && (error as { code?: unknown }).code === 'ER_BAD_FIELD_ERROR';
}

export function isMissingBillingSchemaObject(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  const code = (error as { code?: unknown }).code;
  return code === 'ER_BAD_FIELD_ERROR' || code === 'ER_NO_SUCH_TABLE';
}

export async function startCompanyTrialOnConnection(
  connection: TrialConnection,
  companyId: number,
  userId: number,
  planId: Exclude<CanonicalPlanId, 'crece'>,
): Promise<TrialStartResult> {
  const [rawRows] = await connection.query('SELECT plan,trial_started_at FROM company_subscriptions WHERE company_id=? FOR UPDATE', [companyId]);
  const rows = rawRows as RowDataPacket[];
  if (!rows.length) return 'company-not-found';
  if (rows[0].plan !== 'crece' || rows[0].trial_started_at) return 'ineligible';
  const [rawResult] = await connection.execute(`UPDATE company_subscriptions SET plan=?,status='trialing',billing_period='monthly',
    trial_started_at=UTC_TIMESTAMP(),trial_ends_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY),paid_until=NULL,changed_by=? WHERE company_id=? AND plan='crece' AND trial_started_at IS NULL`, [planId, userId, companyId]);
  const result = rawResult as ResultSetHeader;
  return result.affectedRows ? 'started' : 'conflict';
}

export async function expireCompanyPlanOnConnection(connection: QueryConnection, companyId: number): Promise<void> {
  await connection.query(`UPDATE company_subscriptions SET plan='crece',status='free'
    WHERE company_id=? AND ((status='trialing' AND trial_ends_at<=UTC_TIMESTAMP()) OR (status='active' AND paid_until IS NOT NULL AND paid_until<=UTC_TIMESTAMP()))`, [companyId]);
}
