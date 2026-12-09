import { useCallback, useEffect, useState } from 'react';

type Pilot = {
  status: string;
  scheduledTotal: number;
  maxTotal: number;
  batchSize: number;
  remainingCapacity: number;
  pending: number;
  currentBatch: number | null;
  message: string | null;
  lastBatch: null | { number: number; status: string; count: number; coverageBefore: number; coverageAfter: number | null; requests: number; results: { code: string; title: string; status: string; error: string | null; newItems: number }[] };
  coverage: { activeListings: number; activeWithItems: number; coveragePercent: number; indexedItems: number; dailyQuota?: { remainingRequests: number; remainingEnrichmentRequests: number } };
};

type Props = { csrfToken: string };

export function EnrichmentAdmin({ csrfToken }: Props) {
  const [pilot, setPilot] = useState<Pilot | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/buscador/enrichment/pilot', { credentials: 'same-origin', cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'No se pudo leer el estado del enriquecimiento.');
      setPilot(body as Pilot);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo leer el estado del enriquecimiento.');
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (pilot?.status !== 'running') return;
    const timer = window.setInterval(() => { void refresh(); }, 3000);
    return () => window.clearInterval(timer);
  }, [pilot?.status, refresh]);

  const startBatch = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/buscador/enrichment/pilot/start', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: '{}',
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'No se pudo iniciar el lote.');
      if (body.pilot) setPilot(body.pilot as Pilot);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo iniciar el lote.');
    } finally {
      setBusy(false);
    }
  };

  const processBatch = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/buscador/enrichment/pilot/process', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: '{}',
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'No se pudo procesar el lote activo.');
      if (body.pilot) setPilot(body.pilot as Pilot);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo procesar el lote activo.');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const running = pilot?.status === 'running';
  return (
    <section className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-7">
      <header>
        <p className="text-sm font-semibold text-[#5636D9]">Herramientas internas</p>
        <h1 className="mt-1 text-2xl font-bold text-[#171A24]">Enriquecimiento de búsqueda</h1>
        <p className="mt-2 max-w-3xl text-sm text-[#596273]">Procesa licitaciones vigentes en lotes de hasta 10. Cada ficha respeta la cuota diaria compartida de Mercado Público y evita volver a consultar detalles ya indexados.</p>
      </header>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-xl border border-[#E1E4EA] bg-white p-4"><p className="text-xs text-[#737D91]">Cobertura vigente</p><strong className="mt-1 block text-2xl">{pilot ? `${pilot.coverage.coveragePercent}%` : '—'}</strong><span className="text-xs text-[#596273]">{pilot ? `${pilot.coverage.activeWithItems} de ${pilot.coverage.activeListings}` : 'Cargando'}</span></article>
        <article className="rounded-xl border border-[#E1E4EA] bg-white p-4"><p className="text-xs text-[#737D91]">Partidas indexadas</p><strong className="mt-1 block text-2xl">{pilot?.coverage.indexedItems ?? '—'}</strong></article>
        <article className="rounded-xl border border-[#E1E4EA] bg-white p-4"><p className="text-xs text-[#737D91]">Saldo de cuota</p><strong className="mt-1 block text-2xl">{pilot?.coverage.dailyQuota?.remainingEnrichmentRequests ?? '—'}</strong><span className="text-xs text-[#596273]">solicitudes de enriquecimiento</span></article>
        <article className="rounded-xl border border-[#E1E4EA] bg-white p-4"><p className="text-xs text-[#737D91]">Piloto</p><strong className="mt-1 block text-lg capitalize">{pilot?.status ?? 'Cargando'}</strong><span className="text-xs text-[#596273]">{pilot ? `${pilot.scheduledTotal}/${pilot.maxTotal} programadas · lotes de ${pilot.batchSize}` : ''}</span></article>
      </div>
      <article className="rounded-xl border border-[#E1E4EA] bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Lote manual acotado</h2>
        <p className="mt-1 text-sm text-[#596273]">El piloto selecciona hasta 10 avisos vigentes sin partidas, ejecuta el enriquecimiento y se detiene al terminar. La continuación de otro lote requiere un nuevo inicio manual.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {running ? <button type="button" onClick={() => void processBatch()} disabled={busy || !pilot.pending} className="min-h-10 rounded-lg bg-[#5636D9] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Procesando…' : `Procesar lote ${pilot.currentBatch ?? ''} (${pilot.pending} pendientes)`}</button> : <button type="button" onClick={() => void startBatch()} disabled={busy || !pilot || pilot.remainingCapacity <= 0} className="min-h-10 rounded-lg bg-[#5636D9] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Iniciando…' : 'Iniciar lote de hasta 10'}</button>}
          <button type="button" onClick={() => void refresh()} disabled={busy} className="min-h-10 rounded-lg border border-[#DCE1EA] px-4 py-2 text-sm font-semibold text-[#171A24] disabled:opacity-50">Actualizar estado</button>
          <span className="text-xs text-[#737D91]">{pilot?.message ?? 'Cuota compartida activa; sin continuidad automática.'}</span>
        </div>
      </article>
      {pilot?.lastBatch && <article className="rounded-xl border border-[#E1E4EA] bg-white p-5 sm:p-6"><h2 className="text-lg font-semibold">Último lote #{pilot.lastBatch.number}</h2><p className="mt-1 text-sm text-[#596273]">{pilot.lastBatch.status} · {pilot.lastBatch.count} licitaciones · {pilot.lastBatch.requests} consultas · cobertura {pilot.lastBatch.coverageBefore}% → {pilot.lastBatch.coverageAfter ?? 'en curso'}%</p><ul className="mt-4 divide-y divide-[#E1E4EA]">{pilot.lastBatch.results.map(item => <li key={item.code} className="py-3"><strong className="text-sm">{item.code} · {item.title}</strong><p className="mt-1 text-xs text-[#596273]">{item.status}{item.error ? ` · ${item.error}` : ''} · +{item.newItems} partidas</p></li>)}</ul></article>}
    </section>
  );
}
