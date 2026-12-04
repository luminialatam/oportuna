import type { PoolConnection } from 'mysql2/promise';
import pool from './db.js';
import { canonicalPlans, commercialCatalog, isPlanId, resolveCanonicalPlanId, type PlanId } from '../../shared/planCatalog.js';
import { expireCompanyPlanOnConnection, isMissingBillingSchemaColumn, isMissingBillingSchemaObject } from './subscriptionState.js';

const canonicalPlanEntries = Object.fromEntries(canonicalPlans.map(plan => [plan.id, { id: plan.id, name: plan.name, priceUf: plan.priceUf, description: plan.description, benefits: plan.benefits, ...plan.limits, legacy: false }])) as Record<'crece'|'escala'|'pro', any>;
export const planCatalog = {
  ...canonicalPlanEntries,
  vuela: { ...canonicalPlanEntries.escala, id: 'vuela', name: 'Vuela', legacy: true, canonicalPlanId: 'escala' },
  brilla: { ...canonicalPlanEntries.pro, id: 'brilla', name: 'Brilla', legacy: true, canonicalPlanId: 'pro' },
} as const;
export type { PlanId };
export type BillingPeriod = 'monthly' | 'annual';

export class SubscriptionLimitError extends Error {
  readonly code = 'PLAN_LIMIT_REACHED';
  constructor(readonly metric: 'activeUsers' | 'trackedOpportunities' | 'analysesMonthly' | 'marketAnalytics', readonly limit: number, message: string) { super(message); }
}

export class PendingPlanRequestError extends Error {
  readonly code = 'PLAN_REQUEST_PENDING';
  constructor(message = 'Ya existe una solicitud de cambio de plan pendiente para esta empresa.') { super(message); }
}

export class PlanRequestConflictError extends Error {
  readonly code = 'PLAN_REQUEST_CONFLICT';
  constructor(message: string) { super(message); }
}

export { isPlanId };

export async function expireCompanyPlanIfNeeded(companyId: number, connection: Pick<PoolConnection, 'query'> = pool) {
  await expireCompanyPlanOnConnection(connection, companyId);
}

const billingSchemaProbes: Array<{ name: string; sql: string }> = [
  { name: 'company_subscriptions.billing_columns', sql: 'SELECT billing_period,status,trial_started_at,trial_ends_at,paid_until,changed_by FROM company_subscriptions LIMIT 0' },
  { name: 'company_checkout_quotes', sql: 'SELECT id,company_id,requested_by,plan,purchase_type,uf_date,uf_value,price_uf,net_clp,vat_clp,total_clp,status,checkout_token,flow_order,expires_at,paid_at,created_at,updated_at FROM company_checkout_quotes LIMIT 0' },
  { name: 'company_flow_customers', sql: 'SELECT company_id,flow_customer_id,status,card_type,last4,created_by,updated_at,created_at FROM company_flow_customers LIMIT 0' },
];

export async function getBillingSchemaReadiness(connection: Pick<PoolConnection, 'query'> = pool) {
  const missing: string[] = [];
  for (const probe of billingSchemaProbes) {
    try { await connection.query(probe.sql); }
    catch (error) {
      if (!isMissingBillingSchemaObject(error)) throw error;
      missing.push(probe.name);
    }
  }
  return { available: missing.length === 0, missing };
}

export async function getCompanyPlan(companyId: number, connection: Pick<PoolConnection, 'query'> = pool) {
  try { await expireCompanyPlanIfNeeded(companyId, connection); }
  catch (error) {
    if (!isMissingBillingSchemaColumn(error)) throw error;
    console.warn('[subscription] billing schema is incomplete; plan expiry was not evaluated');
  }
  const [rows] = await connection.query<any[]>('SELECT plan FROM company_subscriptions WHERE company_id=? LIMIT 1', [companyId]);
  const plan = isPlanId(rows[0]?.plan) ? rows[0].plan as PlanId : 'crece';
  return planCatalog[plan];
}

export async function getCompanyPlanSummary(companyId: number, connection: Pick<PoolConnection, 'query'> = pool) {
  const plan = await getCompanyPlan(companyId, connection);
  let subscription: any[] = [];
  const schemaReadiness = await getBillingSchemaReadiness(connection);
  let billingSchemaAvailable = schemaReadiness.available;
  try {
    [subscription] = await connection.query<any[]>('SELECT billing_period billingPeriod,status,trial_started_at trialStartedAt,trial_ends_at trialEndsAt,paid_until paidUntil FROM company_subscriptions WHERE company_id=? LIMIT 1', [companyId]);
  } catch (error) {
    if (!isMissingBillingSchemaColumn(error)) throw error;
    billingSchemaAvailable = false;
    console.warn('[subscription] billing columns are unavailable; returning the stored plan without a billing state');
  }
  const [[users], [pending], [analyses], [tracked], [recommendations]] = await Promise.all([
    connection.query<any[]>('SELECT COUNT(*) total FROM company_memberships WHERE company_id=? AND status=\'active\'', [companyId]),
    connection.query<any[]>("SELECT COUNT(*) total FROM company_invitations WHERE company_id=? AND accepted_at IS NULL AND expires_at>UTC_TIMESTAMP()", [companyId]),
    connection.query<any[]>("SELECT COUNT(*) total FROM company_plan_analysis_usage WHERE company_id=? AND created_at>=DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-01')", [companyId]),
    connection.query<any[]>("SELECT COUNT(*) total FROM company_opportunity_tracking WHERE company_id=? AND estado<>'discarded'", [companyId]),
    connection.query<any[]>("SELECT COUNT(DISTINCT codigo_externo) total FROM company_user_opportunity_states WHERE company_id=? AND first_recommended_at>=DATE_SUB(UTC_DATE(),INTERVAL WEEKDAY(UTC_DATE()) DAY)", [companyId]),
  ]);
  return {
    plan,
    billingPeriod: subscription[0]?.billingPeriod === 'annual' ? 'annual' : 'monthly',
    commercial: { currency: commercialCatalog.currency, billingPeriod: commercialCatalog.billingPeriod, vatRate: commercialCatalog.vatRate, trialDays: commercialCatalog.trialDays, legacyPlanId: plan.legacy ? plan.id : null, mappedPlanId: resolveCanonicalPlanId(plan.id as PlanId) },
    billingSchemaAvailable,
    billingSchemaMissing: schemaReadiness.missing,
    billingStatus: billingSchemaAvailable ? subscription[0]?.status ?? 'free' : 'unknown',
    trialStartedAt: subscription[0]?.trialStartedAt ?? null,
    trialEndsAt: subscription[0]?.trialEndsAt ?? null,
    paidUntil: subscription[0]?.paidUntil ?? null,
    usage: {
      activeUsers: Number(users[0]?.total ?? 0), pendingInvitations: Number(pending[0]?.total ?? 0),
      analysesMonthly: Number(analyses[0]?.total ?? 0), trackedOpportunities: Number(tracked[0]?.total ?? 0),
      recommendationsWeekly: Number(recommendations[0]?.total ?? 0),
    },
  };
}

export async function assertCanInviteMember(connection: PoolConnection, companyId: number) {
  const plan = await getCompanyPlan(companyId, connection);
  const [[active], [pending]] = await Promise.all([
    connection.query<any[]>('SELECT COUNT(*) total FROM company_memberships WHERE company_id=? AND status=\'active\'', [companyId]),
    connection.query<any[]>("SELECT COUNT(*) total FROM company_invitations WHERE company_id=? AND accepted_at IS NULL AND expires_at>UTC_TIMESTAMP()", [companyId]),
  ]);
  if (Number(active[0]?.total ?? 0) + Number(pending[0]?.total ?? 0) >= plan.users) {
    throw new SubscriptionLimitError('activeUsers', plan.users, `El plan ${plan.name} permite ${plan.users} usuario${plan.users === 1 ? '' : 's'} activo${plan.users === 1 ? '' : 's'}. Libera un cupo o cambia el plan.`);
  }
}

export async function assertCanActivateMember(connection: PoolConnection, companyId: number) {
  const plan = await getCompanyPlan(companyId, connection);
  const [[active]] = await connection.query<any[]>('SELECT COUNT(*) total FROM company_memberships WHERE company_id=? AND status=\'active\'', [companyId]);
  if (Number(active?.total ?? 0) >= plan.users) {
    throw new SubscriptionLimitError('activeUsers', plan.users, `El plan ${plan.name} ya alcanzó ${plan.users} usuario${plan.users === 1 ? '' : 's'} activo${plan.users === 1 ? '' : 's'}. Libera un cupo o cambia el plan.`);
  }
}

export async function assertCanTrackOpportunity(connection: PoolConnection, companyId: number) {
  const plan = await getCompanyPlan(companyId, connection);
  if (plan.trackedOpportunities === null) return;
  const [[tracked]] = await connection.query<any[]>("SELECT COUNT(*) total FROM company_opportunity_tracking WHERE company_id=? AND estado<>'discarded'", [companyId]);
  if (Number(tracked?.total ?? 0) >= plan.trackedOpportunities) {
    throw new SubscriptionLimitError('trackedOpportunities', plan.trackedOpportunities, `El plan ${plan.name} permite hasta ${plan.trackedOpportunities} oportunidades activas en Seguimiento. Descarta una o cambia el plan.`);
  }
}

export async function runLimitedListingAnalysis<T>(companyId: number, userId: number, code: string, run: () => Promise<T>) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await expireCompanyPlanIfNeeded(companyId, connection);
    const [subscription] = await connection.query<any[]>('SELECT plan FROM company_subscriptions WHERE company_id=? FOR UPDATE', [companyId]);
    const planId: PlanId = isPlanId(subscription[0]?.plan) ? subscription[0].plan : 'crece';
    const plan = planCatalog[planId];
    const [[used]] = await connection.query<any[]>("SELECT COUNT(*) total FROM company_plan_analysis_usage WHERE company_id=? AND created_at>=DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-01')", [companyId]);
    if (Number(used?.total ?? 0) >= plan.analysesMonthly) {
      throw new SubscriptionLimitError('analysesMonthly', plan.analysesMonthly, `El plan ${plan.name} permite ${plan.analysesMonthly} análisis de fichas al mes. El cupo se renueva el próximo mes o puedes cambiar el plan.`);
    }
    const value = await run();
    await connection.execute('INSERT INTO company_plan_analysis_usage (company_id,user_id,codigo_externo) VALUES (?,?,?)', [companyId, userId, code]);
    await connection.commit();
    return { value, used: Number(used?.total ?? 0) + 1, limit: plan.analysesMonthly };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

async function applyCompanyPlan(connection: PoolConnection, companyId: number, plan: PlanId, changedBy: number, billingPeriod?: BillingPeriod) {
  const [companies] = await connection.query<any[]>('SELECT id FROM companies WHERE id=? FOR UPDATE', [companyId]);
  if (!companies.length) return false;
  await connection.execute("INSERT IGNORE INTO company_subscriptions (company_id,plan) VALUES (?,'crece')", [companyId]);
  await connection.query('SELECT company_id FROM company_subscriptions WHERE company_id=? FOR UPDATE', [companyId]);
  await connection.execute('UPDATE company_subscriptions SET plan=?,billing_period=COALESCE(?,billing_period),changed_by=? WHERE company_id=?', [plan, billingPeriod ?? null, changedBy, companyId]);
  return true;
}

export async function changeCompanyPlan(companyId: number, plan: PlanId, adminUserId: number, billingPeriod?: BillingPeriod) {
  if (plan === 'escala' || plan === 'pro') throw new PlanRequestConflictError('Escala y Pro solo se activan después de una confirmación de pago del backend.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const changed = await applyCompanyPlan(connection, companyId, plan, adminUserId, billingPeriod);
    await connection.commit();
    return changed;
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function requestCompanyPlanChange(companyId: number, requestedBy: number, plan: PlanId, billingPeriod: BillingPeriod) {
  if (plan === 'escala' || plan === 'pro' || plan === 'vuela' || plan === 'brilla') throw new PlanRequestConflictError('Los planes pagados nuevos se inician desde la prueba y el checkout; no se activan mediante una solicitud manual.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [companies] = await connection.query<any[]>('SELECT id FROM companies WHERE id=? FOR UPDATE', [companyId]);
    if (!companies.length) { await connection.rollback(); throw new PlanRequestConflictError('No se encontró la empresa activa.'); }
    await connection.execute("INSERT IGNORE INTO company_subscriptions (company_id,plan) VALUES (?,'crece')", [companyId]);
    const [subscription] = await connection.query<any[]>('SELECT plan,billing_period FROM company_subscriptions WHERE company_id=? FOR UPDATE', [companyId]);
    const currentPlan = isPlanId(subscription[0]?.plan) ? subscription[0].plan : 'crece';
    const currentPeriod: BillingPeriod = subscription[0]?.billing_period === 'annual' ? 'annual' : 'monthly';
    if (currentPlan === plan && currentPeriod === billingPeriod) throw new PlanRequestConflictError('La empresa ya tiene activo ese plan y modalidad.');
    const [pending] = await connection.query<any[]>('SELECT id FROM company_plan_change_requests WHERE company_id=? AND status=\'pending\' LIMIT 1 FOR UPDATE', [companyId]);
    if (pending.length) throw new PendingPlanRequestError();
    const [insert] = await connection.execute<any>('INSERT INTO company_plan_change_requests (company_id,requested_by,requested_plan,billing_period) VALUES (?,?,?,?)', [companyId, requestedBy, plan, billingPeriod]);
    await connection.commit();
    return Number(insert.insertId);
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function listCompanyPlanRequests(companyId: number) {
  const [rows] = await pool.query<any[]>(`SELECT r.id,r.requested_plan requestedPlan,r.billing_period billingPeriod,r.status,r.requested_at requestedAt,
    r.reviewed_at reviewedAt,r.decision_note decisionNote,reviewer.first_name reviewerFirstName,reviewer.last_name reviewerLastName
    FROM company_plan_change_requests r LEFT JOIN app_users reviewer ON reviewer.id=r.reviewed_by
    WHERE r.company_id=? ORDER BY r.requested_at DESC LIMIT 20`, [companyId]);
  return rows.map(row => ({ ...row, id: Number(row.id) }));
}

export async function listPendingCompanyPlanRequests() {
  const [rows] = await pool.query<any[]>(`SELECT r.id,r.company_id companyId,c.nombre_comercial companyName,r.requested_plan requestedPlan,
    r.billing_period billingPeriod,r.requested_at requestedAt,u.first_name requesterFirstName,u.last_name requesterLastName
    FROM company_plan_change_requests r JOIN companies c ON c.id=r.company_id JOIN app_users u ON u.id=r.requested_by
    WHERE r.status='pending' ORDER BY r.requested_at,r.id`);
  return rows.map(row => ({ ...row, id: Number(row.id), companyId: Number(row.companyId) }));
}

export async function reviewCompanyPlanRequest(requestId: number, decision: 'approved' | 'rejected', reviewedBy: number, note: string | null = null) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<any[]>(`SELECT id,company_id,requested_plan,billing_period FROM company_plan_change_requests
      WHERE id=? AND status='pending' LIMIT 1 FOR UPDATE`, [requestId]);
    const request = rows[0];
    if (!request) { await connection.rollback(); return null; }
    if (decision === 'approved') {
      const plan: PlanId = isPlanId(request.requested_plan) ? request.requested_plan : 'crece';
      const period: BillingPeriod = request.billing_period === 'annual' ? 'annual' : 'monthly';
      await applyCompanyPlan(connection, Number(request.company_id), plan, reviewedBy, period);
    }
    await connection.execute('UPDATE company_plan_change_requests SET status=?,reviewed_by=?,reviewed_at=UTC_TIMESTAMP(),decision_note=? WHERE id=? AND status=\'pending\'', [decision, reviewedBy, note, requestId]);
    await connection.commit();
    return { id: requestId, companyId: Number(request.company_id), plan: request.requested_plan, billingPeriod: request.billing_period, status: decision };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function listCompanySubscriptions() {
  const [rows] = await pool.query<any[]>(`SELECT c.id companyId,c.nombre_comercial companyName,COALESCE(s.plan,'crece') plan,COALESCE(s.billing_period,'monthly') billingPeriod,
    (SELECT COUNT(*) FROM company_memberships m WHERE m.company_id=c.id AND m.status='active') activeUsers,
    (SELECT COUNT(*) FROM company_opportunity_tracking t WHERE t.company_id=c.id AND t.estado<>'discarded') trackedOpportunities
    FROM companies c LEFT JOIN company_subscriptions s ON s.company_id=c.id ORDER BY c.nombre_comercial,c.id`);
  return rows.map(row => ({ ...row, companyId: Number(row.companyId), activeUsers: Number(row.activeUsers), trackedOpportunities: Number(row.trackedOpportunities) }));
}
