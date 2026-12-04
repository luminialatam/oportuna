import { createHmac, randomUUID } from 'node:crypto';
import { canonicalPlan, commercialCatalog, type CanonicalPlanId } from '../../shared/planCatalog.js';

export type UfQuote = { planId: Exclude<CanonicalPlanId, 'crece'>; ufDate: string; ufValue: number; priceUf: number; netClp: number; vatClp: number; totalClp: number };
export type FlowPaymentStatus = { status: unknown; commerceOrder: unknown; flowOrder: unknown; currency: unknown; amount: unknown };

export function flowPaymentDecision(flow: FlowPaymentStatus, quote: { id: string; flow_order: number | string; total_clp: number | string }, currentStatus: string): 'activate' | 'already-paid' | 'pending' | 'reject' {
  if (currentStatus === 'paid') return 'already-paid';
  const validPaid = Number(flow.status) === 2 && String(flow.commerceOrder) === quote.id && Number(flow.flowOrder) === Number(quote.flow_order) && String(flow.currency) === 'CLP' && Math.round(Number(flow.amount)) === Number(quote.total_clp);
  if (validPaid) return 'activate';
  return [3, 4, 5].includes(Number(flow.status)) ? 'reject' : 'pending';
}

export function downgradeForExpiry(subscription: { status: string; trialEndsAt?: string | Date | null; paidUntil?: string | Date | null }, now = Date.now()): boolean {
  const expiry = subscription.status === 'trialing' ? subscription.trialEndsAt : subscription.status === 'active' ? subscription.paidUntil : null;
  if (!expiry) return false;
  const time = expiry instanceof Date ? expiry.getTime() : new Date(expiry).getTime();
  return Number.isFinite(time) && time <= now && (subscription.status === 'trialing' || subscription.status === 'active');
}

export function buildUfQuote(planId: Exclude<CanonicalPlanId, 'crece'>, ufDate: string, ufValue: number): UfQuote {
  if (!Number.isFinite(ufValue) || ufValue <= 0) throw new Error('Valor UF inválido.');
  const plan = canonicalPlan(planId);
  const netClp = Math.round(plan.priceUf * ufValue);
  const vatClp = Math.round(netClp * commercialCatalog.vatRate);
  return { planId, ufDate, ufValue, priceUf: plan.priceUf, netClp, vatClp, totalClp: netClp + vatClp };
}

function stripHtml(value: string) {
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
}

function parseChileanNumber(value: string): number | null {
  const normalized = value.trim().replace(/\./g, '').replace(',', '.');
  const number = Number(normalized);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function parseSiiUfTable(html: string, date: string): number | null {
  const [year, monthText, dayText] = date.split('-');
  const month = Number(monthText);
  const day = Number(dayText);
  if (!/^\d{4}$/.test(year ?? '') || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 31) return null;
  if (!html.includes(`UF ${year}`) && !html.includes(`AÑO ${year}`) && !html.includes(`A&Ntilde;O ${year}`)) return null;
  const rows = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((match) => stripHtml(match[1]));
    if (Number(cells[0]) !== day || cells.length < month + 1) continue;
    return parseChileanNumber(cells[month]);
  }
  return null;
}

export function chileanToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export async function getDailyUf(date = chileanToday(), fetcher: typeof fetch = fetch): Promise<number> {
  const year = date.slice(0, 4);
  const response = await fetcher(`https://www.sii.cl/valores_y_fechas/uf/uf${year}.htm`, { signal: AbortSignal.timeout(8000), redirect: 'error', headers: { Accept: 'text/html' } });
  if (!response.ok) throw new Error(`SII respondió HTTP ${response.status}.`);
  const html = await response.text();
  const value = parseSiiUfTable(html, date);
  if (value === null) throw new Error(`SII no publicó un valor UF identificable para ${date}.`);
  return value;
}

export function flowSignature(parameters: Record<string, string>, secret: string): string {
  const payload = Object.entries(parameters).filter(([key]) => key !== 's').sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}${value}`).join('');
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export type FlowConfig = { apiKey: string; secretKey: string; apiBase: 'https://sandbox.flow.cl/api' };
export function getSandboxFlowConfig(env: NodeJS.ProcessEnv = process.env): FlowConfig {
  if (env.FLOW_ENV !== 'sandbox') throw new Error('Flow está deshabilitado: configura FLOW_ENV=sandbox para habilitar el checkout local.');
  const apiKey = env.FLOW_SANDBOX_API_KEY?.trim();
  const secretKey = env.FLOW_SANDBOX_SECRET_KEY?.trim();
  if (!apiKey || !secretKey) throw new Error('Faltan las credenciales sandbox de Flow.');
  return { apiKey, secretKey, apiBase: 'https://sandbox.flow.cl/api' };
}

export function sanitizeFlowErrorMessage(message: unknown, sensitiveValues: string[] = []): string {
  if (typeof message !== 'string' || !message.trim()) return 'sin_mensaje';
  let safe = message.replace(/[\r\n\t]+/g, ' ').slice(0, 500);
  for (const value of [...sensitiveValues].filter(Boolean).sort((a, b) => b.length - a.length)) {
    safe = safe.replace(new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[redactado]');
  }
  return safe
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/https?:\/\/[^\s,;]+/gi, '[url]')
    .replace(/\b(?:api\s*key|secret\s*key|signature|firma|token|credential|credencial|s)\s*[:=]\s*[^\s,;]+/gi, '[credencial]')
    .replace(/\b(?:name|nombre|fullName|email|correo|externalId|customerId)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^,\s;]+)/gi, '[dato_personal]')
    .replace(/\b\d{5,}\b/g, '[dato]')
    .replace(/["'`]/g, '')
    .slice(0, 240);
}

export class FlowRequestError extends Error {
  readonly referenceId: string;
  readonly httpStatus: number;
  readonly flowCode: string;

  constructor(referenceId: string, httpStatus: number, flowCode: string) {
    super(`Flow rechazó la solicitud sandbox (HTTP ${httpStatus}, código ${flowCode}). Referencia: ${referenceId}.`);
    this.name = 'FlowRequestError';
    this.referenceId = referenceId;
    this.httpStatus = httpStatus;
    this.flowCode = flowCode;
  }
}

export async function callFlow(path: string, input: Record<string, string>, method: 'GET' | 'POST' = 'POST', fetcher: typeof fetch = fetch, env: NodeJS.ProcessEnv = process.env): Promise<any> {
  const config = getSandboxFlowConfig(env);
  if (!/^\/(payment|customer)\/[a-zA-Z]+$/.test(path)) throw new Error('Ruta Flow no permitida.');
  const parameters: Record<string, string> = { ...input, apiKey: config.apiKey };
  parameters.s = flowSignature(parameters, config.secretKey);
  const url = `${config.apiBase}${path}`;
  const response = method === 'GET'
    ? await fetcher(`${url}?${new URLSearchParams(parameters)}`, { signal: AbortSignal.timeout(10000), redirect: 'error' })
    : await fetcher(url, { method: 'POST', signal: AbortSignal.timeout(10000), redirect: 'error', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(parameters) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.code) {
    const referenceId = randomUUID();
    const rawFlowCode = String(data?.code ?? '');
    const flowCode = /^\d{1,6}$/.test(rawFlowCode) ? rawFlowCode : 'invalid_response';
    const safeMessage = sanitizeFlowErrorMessage(data?.message ?? data?.error, [config.apiKey, config.secretKey, parameters.s, ...Object.values(input)]);
    // GET requests carry apiKey, signature, and tokens in the query string; never log the full URL.
    console.error(`[billing-flow] request_failed reference=${referenceId} endpoint=${path} status=${response.status} code=${flowCode} message="${safeMessage}"`);
    throw new FlowRequestError(referenceId, response.status, flowCode);
  }
  return data;
}

export function safeFlowRedirect(url: unknown, token: unknown): string {
  if (typeof url !== 'string' || typeof token !== 'string' || token.length < 8 || token.length > 128) throw new Error('Flow devolvió un enlace de checkout inválido.');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.flow.cl') || parsed.username || parsed.password) throw new Error('Flow devolvió un origen de checkout no permitido.');
  parsed.searchParams.set('token', token);
  return parsed.toString();
}
