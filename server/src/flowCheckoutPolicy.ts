import { commercialCatalog, canonicalPlan, isPaidPlanId, type CanonicalPlanId } from '../../shared/planCatalog.js';

export type PaidPlan = Exclude<CanonicalPlanId, 'crece'>;

export function sandboxOrigin(env: NodeJS.ProcessEnv = process.env): string | null {
  try {
    const url = new URL(env.FLOW_SANDBOX_PUBLIC_URL ?? '');
    return url.protocol === 'https:' && !url.username && !url.password &&
      url.pathname === '/' && !url.search && !url.hash ? url.origin : null;
  } catch { return null; }
}

export function sandboxAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  const isolated = (env.APP_ENV === 'staging' && env.OPORTUNA_DEPLOYMENT_PROFILE === 'isolated-staging') ||
    (env.APP_ENV === 'development' && env.NODE_ENV !== 'production');
  return isolated && env.FLOW_SANDBOX_ENABLED === 'true' &&
    Boolean(env.FLOW_SANDBOX_API_KEY?.trim() && env.FLOW_SANDBOX_SECRET_KEY?.trim() && sandboxOrigin(env));
}

export function chileDate(value: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function calculateQuote(plan: unknown, ufValue: number) {
  if (!isPaidPlanId(plan) || !Number.isFinite(ufValue) || ufValue < 1000 || ufValue > 1_000_000) {
    throw new Error('Datos de cotización inválidos');
  }
  const priceUf = canonicalPlan(plan).priceUf;
  const ufCents = Math.round(ufValue * 100);
  const priceHundredths = Math.round(priceUf * 100);
  const netClp = Math.round(ufCents * priceHundredths / 10_000);
  const vatClp = Math.round(netClp * commercialCatalog.vatRate);
  return { plan, priceUf, ufValue: ufCents / 100, netClp, vatClp, totalClp: netClp + vatClp };
}

export async function fetchDailyUf(now = new Date(), fetcher: typeof fetch = fetch) {
  const date = chileDate(now);
  const [year, month, day] = date.split('-');
  let response: Response;
  try {
    response = await fetcher(`https://mindicador.cl/api/uf/${day}-${month}-${year}`, {
      signal: AbortSignal.timeout(8000), redirect: 'error',
    });
  } catch { throw new Error('No se pudo consultar la UF del día'); }
  if (!response.ok) throw new Error('No se pudo consultar la UF del día');
  const data = await response.json() as { codigo?: unknown; serie?: Array<{ fecha?: unknown; valor?: unknown }> };
  const entry = Array.isArray(data.serie) ? data.serie[0] : undefined;
  const parsed = new Date(typeof entry?.fecha === 'string' ? entry.fecha : '');
  if (data.codigo !== 'uf' || !Number.isFinite(parsed.getTime()) || chileDate(parsed) !== date ||
    typeof entry?.valor !== 'number' || !Number.isFinite(entry.valor) || entry.valor < 1000 || entry.valor > 1_000_000) {
    throw new Error('La fuente no informó la UF de hoy');
  }
  return { date, value: entry.valor };
}

export function verifiedSandboxStatus(
  status: Record<string, unknown>, expected: { id: string; totalClp: number; token: string | null; receivedToken: string },
) {
  if (status.commerceOrder !== expected.id || status.currency !== 'CLP' ||
    status.amount !== expected.totalClp || (expected.token !== null && expected.token !== expected.receivedToken) ||
    !Number.isSafeInteger(status.flowOrder) || Number(status.flowOrder) <= 0) {
    throw new Error('La respuesta de Flow no coincide con la orden');
  }
  if (status.status === 2) return { status: 'paid' as const, flowOrder: Number(status.flowOrder) };
  if (status.status === 3 || status.status === 4) return { status: 'rejected' as const, flowOrder: Number(status.flowOrder) };
  if (status.status === 1) return { status: 'payment_pending' as const, flowOrder: Number(status.flowOrder) };
  throw new Error('Estado de Flow desconocido');
}
