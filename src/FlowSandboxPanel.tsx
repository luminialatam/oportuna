import { useCallback, useEffect, useState } from 'react';

type Quote = {
  id: string; plan: 'escala' | 'pro'; ufDate: string; ufValue: number; priceUf: number;
  netClp: number; vatClp: number; totalClp: number; status: string;
};
const clp = (value: number) => new Intl.NumberFormat('es-CL', {
  style: 'currency', currency: 'CLP', maximumFractionDigits: 0,
}).format(value);
const labels: Record<string, string> = {
  quoted: 'Cotización creada', creating: 'Preparando pago', payment_pending: 'Pago pendiente',
  paid: 'Pago de prueba confirmado', rejected: 'Pago rechazado', failed: 'No se pudo crear el pago', expired: 'Cotización vencida',
};

export function FlowSandboxPanel({ csrfToken }: { csrfToken: string }) {
  const [enabled, setEnabled] = useState(false);
  const [latest, setLatest] = useState<Quote | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const response = await fetch('/api/company/flow/sandbox', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudo consultar Flow sandbox.');
    const data = await response.json();
    setEnabled(data.enabled === true);
    if (data.enabled) setLatest(data.latest ?? null);
  }, []);
  useEffect(() => { void refresh().catch(() => {
    if (new URLSearchParams(window.location.search).get('flow') === 'sandbox-return') setError('No se pudo consultar el resultado del pago.');
  }); }, [refresh]);
  async function post(path: string, body: object) {
    const response = await fetch('/api/company/flow/sandbox/' + path, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'No se pudo completar la operación de prueba.');
    return data;
  }
  async function getQuote(plan: 'escala' | 'pro') {
    setBusy(true); setError(''); setQuote(null);
    try { setQuote(await post('quotes', { plan })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cotizar.'); }
    finally { setBusy(false); }
  }
  async function checkout() {
    if (!quote || busy) return;
    setBusy(true); setError('');
    try {
      const result = await post('checkout', { id: quote.id });
      const url = new URL(result.checkoutUrl);
      if (url.origin !== 'https://sandbox.flow.cl') throw new Error('Destino de pago inválido.');
      window.location.assign(url.toString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo iniciar el pago.');
      setBusy(false);
    }
  }
  if (!enabled && !error) return null;
  return <section className="rounded-2xl border border-[#5636D9]/25 bg-white p-5 shadow-sm">
    <h2 className="font-bold text-[#171A24]">Flow · entorno de prueba</h2>
    <p className="mt-1 text-sm text-[#5D6472]">Los pagos de prueba no cobran dinero ni activan planes reales.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {enabled && <>
      <div className="mt-4 flex flex-wrap gap-2">
        {(['escala', 'pro'] as const).map(plan => <button key={plan} disabled={busy} onClick={() => void getQuote(plan)}
          className="rounded-lg border border-[#5636D9]/30 px-4 py-2 text-sm font-semibold text-[#5636D9] disabled:opacity-50">
          Cotizar {plan === 'escala' ? 'Escala' : 'Pro'}
        </button>)}
      </div>
      {quote && <div className="mt-4 rounded-xl bg-[#f0edff] p-4 text-sm">
        <p className="font-semibold">{quote.plan === 'escala' ? 'Escala' : 'Pro'} · {quote.priceUf} UF al mes</p>
        <p>UF del {quote.ufDate} · {clp(quote.ufValue)}</p>
        <p>Neto {clp(quote.netClp)} · IVA {clp(quote.vatClp)}</p>
        <p className="font-bold">Total {clp(quote.totalClp)}</p>
        <button disabled={busy} onClick={() => void checkout()} className="mt-3 rounded-lg bg-[#5636D9] px-4 py-2 font-semibold text-white disabled:opacity-50">
          {busy ? 'Preparando…' : 'Continuar a Flow Sandbox'}
        </button>
      </div>}
      {latest && <div role="status" className="mt-4 text-sm text-[#5D6472]">
        Última prueba · {labels[latest.status] ?? latest.status} · {clp(latest.totalClp)}
        <button className="ml-3 font-semibold text-[#5636D9] underline" onClick={() => void refresh().catch(() => setError('No se pudo actualizar el estado.'))}>Actualizar</button>
      </div>}
    </>}
  </section>;
}
