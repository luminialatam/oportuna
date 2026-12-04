import { randomUUID } from 'node:crypto';
import pool from './db.js';
import { buildUfQuote, callFlow, FlowRequestError, flowPaymentDecision, getDailyUf, getSandboxFlowConfig, safeFlowRedirect, type UfQuote } from './billing.js';
import { expireCompanyPlanIfNeeded, getBillingSchemaReadiness } from './subscriptionService.js';
import { isMissingBillingSchemaColumn, startCompanyTrialOnConnection } from './subscriptionState.js';
import type { CanonicalPlanId } from '../../shared/planCatalog.js';

export class BillingConflictError extends Error { readonly code = 'BILLING_CONFLICT'; }
export class BillingUnavailableError extends Error { readonly code = 'BILLING_UNAVAILABLE'; constructor(message: string, readonly referenceId?: string) { super(message); } }

async function requireBillingSchemaReady() {
  const readiness = await getBillingSchemaReadiness();
  if (!readiness.available) {
    throw new BillingUnavailableError(`La facturación está deshabilitada: esquema incompleto (${readiness.missing.join(', ') || 'company_subscriptions.billing_columns'}).`);
  }
  if (!billingProviderConfigured()) throw new BillingUnavailableError('La facturación está deshabilitada: Flow Sandbox o la URL pública no están configurados correctamente.');
}

function isFlowUsableEmail(email: string): boolean {
  const value = email.trim();
  const match = /^[^\s@]+@([^\s@]+)$/.exec(value);
  if (!match || !/^[^@.]+(?:\.[^@.]+)+$/.test(match[1])) return false;
  return !/\.(?:invalid|example|test|localhost)$/i.test(match[1]);
}

export function billingAppBaseUrl(env: NodeJS.ProcessEnv = process.env) {
  const value = env.APP_PUBLIC_URL?.trim();
  if (!value) throw new BillingUnavailableError('Configura APP_PUBLIC_URL con el origen HTTPS de leasy.cl antes de habilitar Flow.');
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new BillingUnavailableError('APP_PUBLIC_URL no es un origen válido.'); }
  if (parsed.protocol !== 'https:' || parsed.origin !== value.replace(/\/$/, '') || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new BillingUnavailableError('APP_PUBLIC_URL debe ser un origen HTTPS sin ruta, consulta ni fragmento.');
  }
  return parsed.origin;
}

export function billingProviderConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  try {
    getSandboxFlowConfig(env);
    billingAppBaseUrl(env);
    return true;
  } catch { return false; }
}

export async function startCompanyTrial(companyId: number, userId: number, planId: Exclude<CanonicalPlanId, 'crece'>) {
  await requireBillingSchemaReady();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const trialResult = await startCompanyTrialOnConnection(connection, companyId, userId, planId);
    if (trialResult === 'company-not-found') throw new BillingConflictError('No se encontró la suscripción de la empresa activa.');
    if (trialResult === 'ineligible') throw new BillingConflictError('La empresa no puede iniciar otra prueba gratuita.');
    if (trialResult === 'conflict') throw new BillingConflictError('No se pudo iniciar la prueba; vuelve a cargar el plan de la empresa.');
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function quoteCompanyPlan(companyId: number, userId: number, planId: Exclude<CanonicalPlanId, 'crece'>, fetcher: typeof fetch = fetch): Promise<{ id: string; purchaseType: 'initial'|'renewal'; quote: UfQuote; expiresAt: string }> {
  await requireBillingSchemaReady();
  const [subscriptions] = await pool.query<any[]>(`SELECT status,trial_ends_at,paid_until,trial_started_at,
    (status='free' OR (status='trialing' AND trial_ends_at<=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY)) OR (status='active' AND paid_until<=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY))) can_quote FROM company_subscriptions WHERE company_id=? LIMIT 1`, [companyId]);
  const subscription = subscriptions[0];
  if (!subscription?.trial_started_at) throw new BillingConflictError('Inicia primero la prueba de 30 días antes de cotizar el plan.');
  if (!Number(subscription.can_quote)) throw new BillingConflictError('La cotización queda disponible durante los últimos 7 días de la prueba.');
  const purchaseType: 'initial'|'renewal' = subscription.paid_until ? 'renewal' : 'initial';
  const ufDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  let ufValue: number;
  try { ufValue = await getDailyUf(ufDate, fetcher); }
  catch (error) { throw new BillingUnavailableError(error instanceof Error ? error.message : 'No se pudo consultar el valor diario de UF del SII.'); }
  const quote = buildUfQuote(planId, ufDate, ufValue);
  const id = randomUUID();
  const [result] = await pool.execute<any>(`INSERT INTO company_checkout_quotes
    (id,company_id,requested_by,plan,purchase_type,uf_date,uf_value,price_uf,net_clp,vat_clp,total_clp,expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 20 MINUTE))`, [id, companyId, userId, planId, purchaseType, quote.ufDate, quote.ufValue, quote.priceUf, quote.netClp, quote.vatClp, quote.totalClp]);
  if (!result.affectedRows) throw new BillingUnavailableError('No se pudo guardar la cotización.');
  const expiresAt = new Date(Date.now() + 20 * 60_000).toISOString();
  return { id, purchaseType, quote, expiresAt };
}

export async function createCompanyCheckout(companyId: number, quoteId: string, email: string): Promise<{ checkoutUrl: string }> {
  await requireBillingSchemaReady();
  const connection = await pool.getConnection();
  let quote: any;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<any[]>('SELECT * FROM company_checkout_quotes WHERE id=? AND company_id=? FOR UPDATE', [quoteId, companyId]);
    quote = rows[0];
    if (!quote || quote.status !== 'quoted' || new Date(quote.expires_at).getTime() <= Date.now()) throw new BillingConflictError('La cotización no existe, venció o ya fue enviada a Flow. Solicita una cotización nueva.');
    await connection.execute("UPDATE company_checkout_quotes SET status='payment_pending' WHERE id=? AND status='quoted'", [quoteId]);
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }

  try {
    const response = await callFlow('/payment/create', {
      commerceOrder: quoteId,
      subject: `Leasy ${quote.plan} · servicio mensual`,
      currency: 'CLP',
      amount: String(Number(quote.total_clp)),
      email,
      urlConfirmation: `${billingAppBaseUrl()}/api/billing/flow/payment-confirmation`,
      urlReturn: `${billingAppBaseUrl()}/app/suscripcion?checkout=return&quote=${encodeURIComponent(quoteId)}`,
      timeout: '1200',
    });
    const checkoutUrl = safeFlowRedirect(response.url, response.token);
    await pool.execute('UPDATE company_checkout_quotes SET checkout_token=?,flow_order=? WHERE id=? AND status=\'payment_pending\'', [String(response.token), Number(response.flowOrder), quoteId]);
    return { checkoutUrl };
  } catch (error) {
    await pool.execute("UPDATE company_checkout_quotes SET status='quoted' WHERE id=? AND status='payment_pending' AND checkout_token IS NULL", [quoteId]);
    if (error instanceof BillingConflictError || error instanceof BillingUnavailableError) throw error;
    throw new BillingUnavailableError('No se pudo iniciar el checkout sandbox de Flow. Verifica sus credenciales y disponibilidad.');
  }
}

export type CardRegistrationAdapter = {
  assertBillingSchemaReady?(): Promise<void>;
  findCustomer(companyId: number): Promise<string | undefined>;
  saveCustomer(companyId: number, userId: number, customerId: string): Promise<void>;
  markRegistrationPending(companyId: number): Promise<void>;
  callFlow(path: string, input: Record<string, string>): Promise<any>;
};

const cardRegistrationAdapter: CardRegistrationAdapter = {
  async findCustomer(companyId) {
    const [existing] = await pool.query<any[]>('SELECT flow_customer_id,status FROM company_flow_customers WHERE company_id=? LIMIT 1', [companyId]);
    return existing[0]?.flow_customer_id as string | undefined;
  },
  async saveCustomer(companyId, userId, customerId) {
    await pool.execute("INSERT INTO company_flow_customers (company_id,flow_customer_id,status,created_by) VALUES (?,?,'created',?)", [companyId, customerId, userId]);
  },
  async markRegistrationPending(companyId) {
    await pool.execute("UPDATE company_flow_customers SET status='registration_pending',card_type=NULL,last4=NULL WHERE company_id=?", [companyId]);
  },
  callFlow: (path, input) => callFlow(path, input),
};

export async function registerCompanyCard(companyId: number, userId: number, email: string, fullName: string, adapter: CardRegistrationAdapter = cardRegistrationAdapter): Promise<{ checkoutUrl: string }> {
  await (adapter.assertBillingSchemaReady?.() ?? requireBillingSchemaReady());
  let stage = 'customer_lookup';
  try {
    let customerId = await adapter.findCustomer(companyId);
    if (!customerId) {
      const qaEmailOverride = process.env.FLOW_ENV === 'sandbox' && process.env.APP_ENV === 'development'
        ? process.env.FLOW_QA_CUSTOMER_EMAIL?.trim()
        : undefined;
      const flowEmail = qaEmailOverride || email;
      if (!isFlowUsableEmail(flowEmail)) throw new BillingConflictError('La cuenta necesita un correo con dominio válido para registrarse en Flow Sandbox.');
      stage = 'customer_create';
      const customer = await adapter.callFlow('/customer/create', { name: fullName.slice(0, 100), email: flowEmail.slice(0, 320), externalId: String(companyId) });
      customerId = String(customer.customerId ?? '');
      if (!/^cus_[a-zA-Z0-9_-]{4,70}$/.test(customerId)) throw new BillingUnavailableError('Flow no devolvió un identificador de cliente válido.');
      await adapter.saveCustomer(companyId, userId, customerId);
    }
    stage = 'customer_register';
    const callback = await adapter.callFlow('/customer/register', { customerId, url_return: `${billingAppBaseUrl()}/api/billing/flow/card-confirmation` });
    const checkoutUrl = safeFlowRedirect(callback.url, callback.token);
    await adapter.markRegistrationPending(companyId);
    return { checkoutUrl };
  } catch (error) {
    if (error instanceof BillingUnavailableError || error instanceof BillingConflictError) throw error;
    if (error instanceof FlowRequestError) throw new BillingUnavailableError(error.message, error.referenceId);
    const referenceId = randomUUID();
    const failure = error as NodeJS.ErrnoException;
    const type = error instanceof Error ? error.name.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'Error' : 'UnknownError';
    const code = typeof failure?.code === 'string' && /^[A-Z0-9_-]{1,40}$/.test(failure.code) ? failure.code : 'unknown';
    console.error(`[billing-flow] transport_failed reference=${referenceId} stage=${stage} type=${type} code=${code}`);
    throw new BillingUnavailableError('No se pudo iniciar el registro de tarjeta sandbox de Flow. Verifica disponibilidad y configuración.', referenceId);
  }
}

export async function registerCompanyCardResponse(companyId: number, userId: number, email: string, fullName: string, adapter?: CardRegistrationAdapter): Promise<{ status: 200 | 409 | 503; body: { checkoutUrl: string } | { error: string; code: string; referenceId?: string } }> {
  try {
    return { status: 200, body: await registerCompanyCard(companyId, userId, email, fullName, adapter) };
  } catch (error) {
    if (error instanceof BillingConflictError) return { status: 409, body: { error: error.message, code: error.code } };
    if (!(error instanceof BillingUnavailableError)) throw error;
    return { status: 503, body: { error: error.message, code: error.code, ...(error.referenceId ? { referenceId: error.referenceId } : {}) } };
  }
}

export async function confirmCompanyCardRegistration(token: string): Promise<boolean> {
  const status = await callFlow('/customer/getRegisterStatus', { token }, 'GET');
  const customerId = typeof status.customerId === 'string' ? status.customerId : '';
  const success = String(status.status) === '1' && /^cus_[a-zA-Z0-9_-]{4,70}$/.test(customerId);
  if (!customerId) return false;
  const [result] = await pool.execute<any>(`UPDATE company_flow_customers SET status=?,card_type=?,last4=?
    WHERE flow_customer_id=?`, [success ? 'card_active' : 'registration_failed', success ? String(status.creditCardType ?? '').slice(0, 40) : null, success && /^\d{4}$/.test(String(status.last4CardDigits)) ? String(status.last4CardDigits) : null, customerId]);
  return Number(result.affectedRows) > 0 && success;
}

export async function confirmCompanyPayment(token: string): Promise<boolean> {
  const status = await callFlow('/payment/getStatus', { token }, 'GET');
  const [rows] = await pool.query<any[]>('SELECT * FROM company_checkout_quotes WHERE checkout_token=? LIMIT 1', [token]);
  const quote = rows[0];
  if (!quote) return false;
  const decision = flowPaymentDecision(status, quote, quote.status);
  if (decision === 'already-paid') return true;
  if (decision === 'reject') { await pool.execute("UPDATE company_checkout_quotes SET status='rejected' WHERE id=? AND status='payment_pending'", [quote.id]); return true; }
  if (decision !== 'activate') return false;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [locked] = await connection.query<any[]>('SELECT id,company_id,plan,status,trial_ends_at FROM company_checkout_quotes WHERE id=? FOR UPDATE', [quote.id]);
    const item = locked[0];
    if (!item) { await connection.rollback(); return false; }
    if (item.status === 'paid') { await connection.commit(); return true; }
    if (item.status !== 'payment_pending') { await connection.rollback(); return false; }
    await connection.execute("UPDATE company_checkout_quotes SET status='paid',paid_at=UTC_TIMESTAMP() WHERE id=?", [item.id]);
    const [subscriptionUpdate] = await connection.execute<any>(`UPDATE company_subscriptions SET plan=?,status='active',billing_period='monthly',
      paid_until=DATE_ADD(IF(status='trialing' AND trial_ends_at>UTC_TIMESTAMP(),trial_ends_at,IF(status='active' AND paid_until>UTC_TIMESTAMP(),paid_until,UTC_TIMESTAMP())),INTERVAL 1 MONTH),changed_by=? WHERE company_id=?`, [item.plan, quote.requested_by, item.company_id]);
    if (!subscriptionUpdate.affectedRows) throw new BillingUnavailableError('La suscripción de la empresa no está disponible para activar el pago confirmado.');
    await connection.commit();
    return true;
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function getCompanyBillingStatus(companyId: number) {
  const schemaReadiness = await getBillingSchemaReadiness();
  if (!schemaReadiness.available) {
    return { subscription: null, paymentMethod: null, latestQuote: null, billingSchemaAvailable: false, billingSchemaMissing: schemaReadiness.missing, billingActionsAvailable: false };
  }
  try { await expireCompanyPlanIfNeeded(companyId); }
  catch (error) {
    if (!isMissingBillingSchemaColumn(error)) throw error;
    console.warn('[billing] billing schema is incomplete; payment status is unavailable');
    return { subscription: null, paymentMethod: null, latestQuote: null, billingSchemaAvailable: false, billingSchemaMissing: ['company_subscriptions.billing_columns'], billingActionsAvailable: false };
  }
  const [[subscriptions], [cards], [quotes]] = await Promise.all([
    pool.query<any[]>('SELECT status,trial_started_at trialStartedAt,trial_ends_at trialEndsAt,paid_until paidUntil FROM company_subscriptions WHERE company_id=? LIMIT 1', [companyId]),
    pool.query<any[]>('SELECT status,card_type cardType,last4 FROM company_flow_customers WHERE company_id=? LIMIT 1', [companyId]),
    pool.query<any[]>('SELECT id,plan,purchase_type purchaseType,uf_date ufDate,uf_value ufValue,price_uf priceUf,net_clp netClp,vat_clp vatClp,total_clp totalClp,expires_at expiresAt,status FROM company_checkout_quotes WHERE company_id=? ORDER BY created_at DESC LIMIT 1', [companyId]),
  ]);
  const quote = quotes[0] ?? null;
  return { subscription: subscriptions[0] ?? null, paymentMethod: cards[0] ?? null, latestQuote: quote ? { ...quote, ufValue: Number(quote.ufValue), priceUf: Number(quote.priceUf), netClp: Number(quote.netClp), vatClp: Number(quote.vatClp), totalClp: Number(quote.totalClp) } : null, billingSchemaAvailable: true, billingSchemaMissing: [], billingActionsAvailable: billingProviderConfigured() };
}
