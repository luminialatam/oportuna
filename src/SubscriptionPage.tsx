import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock3, CreditCard, LoaderCircle, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { canonicalPlans, commercialCatalog, type CanonicalPlanId } from '../shared/planCatalog';
import { billingReturnNotice } from './billingReturn';
import { clearPlanIntent } from './planIntent';
import { subscriptionRefreshDelay } from './subscriptionRefresh';
import { apiErrorMessage } from './apiErrorMessage';
import { canonicalCurrentPlanId, planEquivalence } from './subscriptionPlanPresentation';

type PlanId = CanonicalPlanId | 'vuela' | 'brilla';
type Plan = { id: PlanId; name: string; priceUf: number; users: number; analysesMonthly: number; recommendationsWeekly: number | null; trackedOpportunities: number | null; marketAnalytics: boolean; legacy?: boolean; canonicalPlanId?: CanonicalPlanId };
type PlanRequest = { id: number; requestedPlan: PlanId; billingPeriod: 'monthly' | 'annual'; status: 'pending' | 'approved' | 'rejected'; requestedAt: string; reviewedAt: string | null; decisionNote: string | null };
type Summary = { plan: Plan; billingPeriod: 'monthly' | 'annual'; billingSchemaAvailable?: boolean; billingSchemaMissing?: string[]; billingStatus: 'active' | 'trialing' | 'free' | 'unknown'; trialStartedAt: string | null; trialEndsAt: string | null; paidUntil: string | null; usage: { activeUsers: number; pendingInvitations: number; analysesMonthly: number; trackedOpportunities: number; recommendationsWeekly: number } };
type BillingStatus = { billingSchemaAvailable: boolean; billingSchemaMissing?: string[]; billingActionsAvailable: boolean; subscription: { status: string; trialStartedAt: string | null; trialEndsAt: string | null; paidUntil: string | null } | null; paymentMethod: { status: string; cardType: string | null; last4: string | null } | null; latestQuote: null | { id: string; plan: 'escala' | 'pro'; purchaseType: 'initial'|'renewal'; ufDate: string; ufValue: number; priceUf: number; netClp: number; vatClp: number; totalClp: number; expiresAt: string; status: string } };
type Quote = { id: string; plan: 'escala' | 'pro'; purchaseType: 'initial'|'renewal'; ufDate: string; ufValue: number; priceUf: number; netClp: number; vatClp: number; totalClp: number; expiresAt: string };
type ApiResult<T> = { response: Response; data: T };
const money = (amount: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(amount);
const dateLabel = (value: string | null) => value ? new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago' }).format(new Date(value)) : '';
const planLabels: Record<PlanId, string> = { crece: 'Crece', escala: 'Escala', pro: 'Pro', vuela: 'Vuela (legado)', brilla: 'Brilla (legado)' };

async function request<T>(url: string, csrfToken: string, body?: unknown): Promise<ApiResult<T>> {
  const response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? undefined : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(apiErrorMessage(response.status, data?.error));
  return { response, data: data as T };
}

export function SubscriptionPage({ companyId, csrfToken, canRequest, onPlanLoaded }: { companyId: number | null; csrfToken: string; canRequest: boolean; onPlanLoaded?: (summary: Summary) => void }) {
  const onPlanLoadedRef = useRef(onPlanLoaded);
  const loadConfigRef = useRef({ csrfToken, canRequest, checkoutReturn: false });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [requests, setRequests] = useState<PlanRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [checkoutReturn] = useState(() => new URLSearchParams(window.location.search).get('checkout') === 'return');
  loadConfigRef.current = { csrfToken, canRequest, checkoutReturn };
  const loadedForSessionRef = useRef('');
  const desiredPlan = useMemo(() => {
    const id = new URLSearchParams(window.location.search).get('plan');
    return id === 'crece' || id === 'escala' || id === 'pro' ? id : null;
  }, []);

  useEffect(() => { onPlanLoadedRef.current = onPlanLoaded; }, [onPlanLoaded]);

  useEffect(() => {
    if (desiredPlan) clearPlanIntent();
  }, [desiredPlan]);

  const load = useCallback(async () => {
    const config = loadConfigRef.current;
    setLoading(true); setError('');
    try {
      const [planResult, billingResult, requestResult] = await Promise.all([
        request<Summary>('/api/company/plan', config.csrfToken),
        config.canRequest ? request<BillingStatus>('/api/company/billing/status', config.csrfToken) : Promise.resolve(null),
        config.canRequest ? request<{ requests: PlanRequest[] }>('/api/company/plan-requests', config.csrfToken) : Promise.resolve(null),
      ]);
      const next = planResult.data;
      if (!next?.plan || !next.plan.id || !next.usage || !Number.isFinite(next.plan.users)) throw new Error('La respuesta del plan está incompleta. Vuelve a intentarlo.');
      setSummary(next); onPlanLoadedRef.current?.(next);
      setBilling(billingResult?.data ?? null);
      setRequests(Array.isArray(requestResult?.data.requests) ? requestResult.data.requests : []);
      const returned = new URLSearchParams(window.location.search);
      const returnNotice = config.checkoutReturn ? billingReturnNotice('?checkout=return') : billingReturnNotice(window.location.search);
      if (returnNotice) setNotice(returnNotice);
      if (returned.has('checkout') || returned.has('paymentMethod')) window.history.replaceState({}, '', window.location.pathname);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cargar el plan de la empresa.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const key = `${companyId ?? ''}:${csrfToken}:${canRequest}`;
    if (loadedForSessionRef.current === key) return;
    loadedForSessionRef.current = key;
    void load();
  }, [canRequest, companyId, csrfToken, load]);
  useEffect(() => {
    if (!summary) return;
    const expiration = summary.billingStatus === 'trialing' ? summary.trialEndsAt : summary.billingStatus === 'active' ? summary.paidUntil : null;
    if (!expiration) return;
    const delay = subscriptionRefreshDelay(new Date(expiration).getTime(), Date.now());
    if (delay === null) return;
    const timer = window.setTimeout(() => void load(), delay);
    return () => window.clearTimeout(timer);
  }, [summary, load]);

  const startTrial = async (plan: Exclude<CanonicalPlanId, 'crece'>) => {
    setBusy(`trial:${plan}`); setError(''); setNotice('');
    try { await request('/api/company/trial', csrfToken, { plan }); setNotice(`La prueba de ${planLabels[plan]} comenzó. No se solicitó tarjeta ni se inició un cobro.`); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo iniciar la prueba.'); }
    finally { setBusy(''); }
  };

  const registerCard = async () => {
    setBusy('card'); setError('');
    try { const result = await request<{ checkoutUrl: string }>('/api/company/billing/payment-method', csrfToken, {}); window.location.assign(result.data.checkoutUrl); }
    catch (cause) { setBusy(''); setError(cause instanceof Error ? cause.message : 'No se pudo abrir Flow.'); }
  };

  const createQuote = async (plan: Exclude<CanonicalPlanId, 'crece'>) => {
    setBusy(`quote:${plan}`); setError(''); setNotice(''); setQuote(null);
    try { const result = await request<{ id: string; purchaseType: Quote['purchaseType']; quote: Omit<Quote, 'id'|'expiresAt'|'plan'|'purchaseType'> & { planId: Quote['plan'] }; expiresAt: string }>('/api/company/billing/quote', csrfToken, { plan }); setQuote({ ...result.data.quote, plan: result.data.quote.planId, purchaseType: result.data.purchaseType, id: result.data.id, expiresAt: result.data.expiresAt }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo consultar la UF y preparar la cotización.'); }
    finally { setBusy(''); }
  };

  const pay = async () => {
    if (!quote) return;
    setBusy('checkout'); setError('');
    try { const result = await request<{ checkoutUrl: string }>('/api/company/billing/checkout', csrfToken, { quoteId: quote.id }); window.location.assign(result.data.checkoutUrl); }
    catch (cause) { setBusy(''); setError(cause instanceof Error ? cause.message : 'No se pudo iniciar el checkout.'); }
  };

  const currentPlanId = summary?.plan.id;
  const currentCanonicalId = canonicalCurrentPlanId(summary?.plan);
  const equivalentPlanId = planEquivalence(summary?.plan);
  const billingActionsReady = canRequest && summary?.billingSchemaAvailable === true && billing?.billingSchemaAvailable === true && billing?.billingActionsAvailable === true;
  const canStartTrial = billingActionsReady && currentPlanId === 'crece' && !summary?.trialStartedAt;
  const isWithinBillingWindow = Boolean(summary?.billingStatus === 'trialing' && summary.trialEndsAt && new Date(summary.trialEndsAt).getTime() <= Date.now() + 7 * 86400_000) || Boolean(summary?.billingStatus === 'active' && summary.paidUntil && new Date(summary.paidUntil).getTime() <= Date.now() + 7 * 86400_000) || Boolean(summary?.trialStartedAt && summary.billingStatus === 'free');
  const activePendingRequest = requests.find((item) => item.status === 'pending');

  return <div className="mx-auto w-full max-w-6xl space-y-6">
    <header className="border-b border-[#E1E4EA] pb-4">
      <div className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#5636D9]"><Sparkles size={15} /> Cuenta</div>
      <h1 className="text-2xl font-bold text-[#171A24]">Plan y suscripción</h1>
      <p className="mt-1 text-sm text-[#5D6472]">Planes y beneficios se comparten con leasy.cl. La UF se cotiza en el servidor al preparar cada pago.</p>
    </header>
    {loading && <div role="status" className="flex items-center gap-2 rounded-xl border border-[#E1E4EA] bg-white p-6 text-sm text-[#5D6472]"><LoaderCircle size={18} className="animate-spin" /> Cargando plan, prueba y pagos…</div>}
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}<button className="ml-3 inline-flex items-center gap-1 font-semibold underline" onClick={() => void load()}><RefreshCw size={13} /> Reintentar</button></div>}
    {notice && <div role="status" className={`rounded-xl border p-4 text-sm ${checkoutReturn ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
      {notice}
      {checkoutReturn && <button type="button" disabled={loading} className="ml-3 inline-flex items-center gap-1 font-semibold underline disabled:opacity-50" onClick={() => void load()}><RefreshCw size={13} /> {loading ? 'Actualizando…' : 'Actualizar estado'}</button>}
    </div>}
    {summary && (summary.billingSchemaAvailable === false || billing?.billingSchemaAvailable === false || (canRequest && billing?.billingActionsAvailable === false)) && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">El plan actual se muestra desde los datos existentes. {summary.billingSchemaAvailable === false || billing?.billingSchemaAvailable === false ? 'El esquema de facturación no está completo.' : 'Flow Sandbox o el origen HTTPS público no están configurados para habilitar el flujo.'} Las acciones de prueba, registro de medio de pago y pago están deshabilitadas.</div>}
    {!loading && !summary && !error && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No recibimos información del plan. <button className="font-semibold underline" onClick={() => void load()}>Reintentar</button></div>}
    {summary && <>
      <section className="rounded-2xl border border-[#5636D9]/25 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><span className="text-xs font-bold uppercase tracking-wide text-[#5636D9]">Plan de la empresa</span><h2 className="mt-1 text-xl font-bold text-[#171A24]">{summary.plan.name}{summary.plan.legacy ? ' · condición legada' : ''}</h2><p className="mt-1 text-sm text-[#5D6472]">{summary.plan.legacy ? 'Suscripción Vuela/Brilla preexistente: se conserva sin modificar sus términos.' : summary.plan.id === 'crece' ? 'Gratis' : `${summary.plan.priceUf.toLocaleString('es-CL')} UF + IVA al mes`}</p></div>
          <span className="rounded-full bg-[#f0edff] px-3 py-1 text-xs font-semibold text-[#5636D9]">{summary.billingStatus === 'trialing' ? 'Prueba activa' : summary.billingStatus === 'active' ? 'Activa' : summary.billingStatus === 'unknown' ? 'Estado no disponible' : 'Crece'}</span>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">{[
          ['Usuarios activos', summary.usage.activeUsers, summary.plan.users],
          ['Análisis este mes', summary.usage.analysesMonthly, summary.plan.analysesMonthly],
          ['Recomendaciones esta semana', summary.usage.recommendationsWeekly, summary.plan.recommendationsWeekly],
          ['Oportunidades en seguimiento', summary.usage.trackedOpportunities, summary.plan.trackedOpportunities],
        ].map(([label, value, limit]) => <div key={String(label)}><div className="mb-1 flex justify-between gap-2 text-xs"><span className="text-[#5D6472]">{label}</span><b className="text-[#171A24]">{Number(value).toLocaleString('es-CL')} / {limit === null ? 'Sin tope' : Number(limit).toLocaleString('es-CL')}</b></div>{limit === null ? <div className="h-2 rounded-full bg-emerald-100" /> : <div className="h-2 overflow-hidden rounded-full bg-[#F0F1F4]"><div className="h-full rounded-full bg-[#5636D9]" style={{ width: `${Math.min(100, Number(limit) ? Number(value) / Number(limit) * 100 : 0)}%` }} /></div>}</div>)}</div>
        {summary.plan.legacy && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{summary.plan.name} sigue siendo el plan actual guardado para la empresa. {equivalentPlanId ? `${summary.plan.name} equivale a ${planLabels[equivalentPlanId]} en el catálogo vigente, solo como referencia.` : ''} No se ha migrado; conserva sus condiciones y límites hasta que la empresa acepte un cambio.</p>}
      </section>

      {summary.trialStartedAt && <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-sm text-blue-950">
        <div className="flex items-start gap-3"><Clock3 className="mt-0.5 shrink-0" size={19}/><div><h2 className="font-bold">{summary.billingStatus === 'trialing' ? 'Prueba de 30 días sin tarjeta' : summary.billingStatus === 'active' ? 'Período pagado' : 'La prueba o período pagado terminó'}</h2><p className="mt-1">{summary.billingStatus === 'trialing' ? `Finaliza ${dateLabel(summary.trialEndsAt)}. No se te cobrará automáticamente. Puedes registrar un medio de pago con Flow y revisar la cotización antes de pagar.` : summary.billingStatus === 'active' ? `Pago confirmado hasta ${dateLabel(summary.paidUntil)}. No habrá renovación automática; revisa una nueva cotización antes del vencimiento.` : 'Sin un pago confirmado, la empresa queda en Crece. Sus datos y oportunidades se conservan.'}</p>
          {billingActionsReady && summary.billingStatus === 'trialing' && <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy !== '' || loading || billing?.paymentMethod?.status === 'card_active'} onClick={() => void registerCard()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#5636D9] px-4 text-sm font-semibold text-white disabled:opacity-50"><CreditCard size={16}/>{busy === 'card' ? 'Abriendo Flow…' : billing?.paymentMethod?.status === 'card_active' ? `Medio registrado${billing.paymentMethod.last4 ? ` · •••• ${billing.paymentMethod.last4}` : ''}` : 'Registrar medio de pago en Flow'}</button>{isWithinBillingWindow && <button type="button" disabled={busy !== '' || loading} onClick={() => void createQuote(equivalentPlanId === 'pro' ? 'pro' : 'escala')} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-blue-300 bg-white px-4 text-sm font-semibold text-blue-950 disabled:opacity-50">Cotizar pago mensual</button>}</div>}
        </div></div>
      </section>}

      {quote && <section aria-live="polite" className="rounded-2xl border border-[#DCE1EA] bg-white p-5 shadow-sm"><h2 className="text-lg font-bold text-[#171A24]">Revisa el importe antes de abrir Flow</h2><p className="mt-1 text-sm text-[#5D6472]">{quote.purchaseType === 'initial' ? 'Pago inicial después de la prueba' : 'Renovación manual por un mes'} · {planLabels[quote.plan]} · UF del SII al {quote.ufDate} ({money(quote.ufValue)} CLP por UF). Vence {dateLabel(quote.expiresAt)}.</p><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">{[['Precio',`${quote.priceUf} UF`],['Neto',`$${money(quote.netClp)} CLP`],[`IVA ${commercialCatalog.vatRate * 100}%`,`$${money(quote.vatClp)} CLP`],['Total',`$${money(quote.totalClp)} CLP`]].map(([label,value])=><div key={label} className="rounded-lg bg-[#F7F8FA] p-3"><dt className="text-xs text-[#667085]">{label}</dt><dd className="mt-1 font-bold text-[#171A24]">{value}</dd></div>)}</dl><div className="mt-4 flex flex-wrap gap-2">{billingActionsReady && <button type="button" disabled={busy !== ''} onClick={() => void pay()} className="min-h-10 rounded-lg bg-[#5636D9] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy === 'checkout' ? 'Conectando con Flow…' : 'Continuar al checkout sandbox'}</button>}<button type="button" onClick={() => setQuote(null)} className="min-h-10 rounded-lg border border-[#DCE1EA] px-4 text-sm font-semibold text-[#475467]">Cancelar</button></div><p className="mt-3 text-xs text-[#667085]">El servidor fija el monto de esta orden y valida la confirmación con Flow. El navegador no puede cambiar precio, UF ni IVA.</p></section>}

      <section className="grid gap-4 lg:grid-cols-3" aria-label="Catálogo de planes">
        {canonicalPlans.map((option) => {
          const isCurrent = currentCanonicalId === option.id;
          const amount = option.priceUf === 0 ? 'Gratis' : `${option.priceUf.toLocaleString('es-CL')} UF + IVA / mes`;
          return <article key={option.id} id={`plan-${option.id}`} className={`flex flex-col rounded-2xl border bg-white p-5 shadow-sm ${desiredPlan === option.id ? 'border-[#5636D9] ring-2 ring-[#5636D9]/20' : 'border-[#E1E4EA]'}`}>
            <div className="flex items-start justify-between gap-2"><div><h3 className="text-lg font-bold text-[#171A24]">{option.name}</h3><p className="mt-1 text-sm font-semibold text-[#5636D9]">{amount}</p></div>{isCurrent && <span className="rounded-full bg-[#f0edff] px-2.5 py-1 text-[11px] font-semibold text-[#5636D9]">Plan actual</span>}</div>
            <p className="mt-3 min-h-10 text-sm text-[#5D6472]">{option.description}</p><ul className="mt-3 flex-1 space-y-2 text-sm text-[#4C5568]">{option.benefits.map((benefit) => <li key={benefit} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-emerald-600"/><span>{benefit}</span></li>)}</ul>
            {option.id === 'crece' ? <p className="mt-5 text-xs text-[#667085]">Sin cobro ni período de prueba.</p> : !billingActionsReady ? <p className="mt-5 rounded-lg bg-[#F7F8FA] p-3 text-xs text-[#667085]">Acciones deshabilitadas: {summary.billingSchemaAvailable === false || billing?.billingSchemaAvailable === false ? 'el esquema de facturación está incompleto.' : 'Flow Sandbox o el origen HTTPS público no están configurados.'}</p> : canRequest && canStartTrial ? <button type="button" disabled={busy !== '' || loading} onClick={() => void startTrial(option.id as Exclude<CanonicalPlanId, 'crece'>)} className="mt-5 min-h-10 rounded-xl bg-[#5636D9] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy === `trial:${option.id}` ? 'Iniciando prueba…' : `Probar ${option.name} 30 días gratis`}</button> : canRequest && isWithinBillingWindow && (summary.billingStatus === 'trialing' || summary.billingStatus === 'active' || summary.billingStatus === 'free') ? <button type="button" disabled={busy !== '' || loading} onClick={() => void createQuote(option.id as Exclude<CanonicalPlanId, 'crece'>)} className="mt-5 min-h-10 rounded-xl border border-[#5636D9] px-4 text-sm font-semibold text-[#5636D9] disabled:opacity-50">{busy === `quote:${option.id}` ? 'Preparando cotización…' : `Cotizar ${option.name} con UF del día`}</button> : <p className="mt-5 rounded-lg bg-[#F7F8FA] p-3 text-xs text-[#667085]">{!canRequest ? 'Solicita a un administrador de la empresa que gestione el plan.' : summary.trialStartedAt ? 'El pago se habilita durante los últimos 7 días del período. No se realizarán cargos automáticos.' : 'Puedes iniciar la prueba sin ingresar una tarjeta.'}</p>}
          </article>;
        })}
      </section>

      {summary.trialStartedAt && <section className="rounded-xl border border-[#E1E4EA] bg-white p-4 text-sm text-[#475467]"><div className="flex items-start gap-2"><ShieldCheck className="mt-0.5 shrink-0 text-emerald-600" size={18}/><p>El medio de pago lo administra Flow; Leasy no almacena datos de tarjeta. Una tarjeta registrada no habilita cobros automáticos. Al vencer cada período sin un pago confirmado, el plan pasa a Crece y conserva los datos de la empresa.</p></div></section>}
      {activePendingRequest && <section role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><b>Solicitud histórica pendiente:</b> {planLabels[activePendingRequest.requestedPlan]} ({activePendingRequest.billingPeriod === 'annual' ? 'anual' : 'mensual'}). La empresa mantiene el plan actual hasta que se resuelva.</section>}
      {canRequest && requests.length > 0 && <section className="rounded-2xl border border-[#E1E4EA] bg-white p-5"><h2 className="font-bold text-[#171A24]">Historial de solicitudes existentes</h2><div className="mt-2 divide-y divide-[#E9ECF1]">{requests.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span>{planLabels[item.requestedPlan]} · {item.billingPeriod === 'annual' ? 'Anual' : 'Mensual'} · {dateLabel(item.requestedAt)}</span><b>{item.status === 'pending' ? 'Pendiente' : item.status === 'approved' ? 'Aprobada' : 'Rechazada'}</b></div>)}</div></section>}
      <p className="text-center text-xs text-[#737D91]">Renovación en UF no automatizada. Cada pago requiere una cotización del día y confirmación explícita en Flow; el vencimiento sin pago vuelve a Crece.</p>
    </>}
  </div>;
}
