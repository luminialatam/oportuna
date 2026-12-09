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
type Candidate = { code: string; title: string; closeAt: string; reason: string; priorityEvidence: { query: string; term: string; source: string; kind: 'query' | 'profile' }[] };

export function EnrichmentAdmin({ csrfToken }: Props) {
  const [pilot, setPilot] = useState<Pilot | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [priorityQueries, setPriorityQueries] = useState('impresión gran formato\nmolino coloidal');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [previewReady, setPreviewReady] = useState(false);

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

  const preview = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/buscador/enrichment/pilot/compare', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ priorityQueries: priorityQueries.split('\n').map(item => item.trim()).filter(Boolean) }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'No se pudo actualizar la selección.');
      setCandidates(body.candidates as Candidate[]);
      setSelectedCodes([]);
      setPreviewReady(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar la selección.');
    } finally {
      setBusy(false);
    }
  };

  const startBatch = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/buscador/enrichment/pilot/start-thematic', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ codes: selectedCodes, priorityQueries: priorityQueries.split('\n').map(item => item.trim()).filter(Boolean) }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'No se pudo preparar el lote temático.');
      if (body.pilot) setPilot(body.pilot as Pilot);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo preparar el lote temático.');
    } finally { setBusy(false); }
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
        <p className="mt-1 text-sm text-[#596273]">La vista previa prioriza búsquedas pendientes y palabras del perfil de empresa. Solo permite programar avisos vigentes con evidencia textual, sin partidas y no procesados previamente.</p>
        {!running && <div className="mt-4 space-y-3">
          <label className="block text-sm font-medium text-[#171A24]" htmlFor="pilot-priority-queries">Consultas prioritarias, una por línea</label>
          <textarea id="pilot-priority-queries" value={priorityQueries} onChange={event => { setPriorityQueries(event.target.value); setPreviewReady(false); }} rows={3} className="w-full rounded-lg border border-[#DCE1EA] p-3 text-sm" />
          <button type="button" onClick={() => void preview()} disabled={busy || !pilot || pilot.remainingCapacity <= 0} className="min-h-10 rounded-lg border border-[#DCE1EA] px-4 py-2 text-sm font-semibold text-[#171A24] disabled:opacity-50">{busy ? 'Consultando…' : 'Actualizar candidatas'}</button>
          {previewReady && <div className="space-y-3" aria-live="polite">
            <p className="text-sm font-semibold">{candidates.length} candidatas con evidencia · máximo 10</p>
            {candidates.length === 0 && <p className="text-sm text-[#596273]">No hay avisos vigentes sin partidas que coincidan con estas consultas o el perfil.</p>}
            {candidates.map(candidate => <label key={candidate.code} className="block rounded-lg border border-[#E1E4EA] p-3 text-sm">
              <span className="flex gap-2"><input type="checkbox" checked={selectedCodes.includes(candidate.code)} onChange={event => setSelectedCodes(current => event.target.checked ? [...current, candidate.code].slice(0, 10) : current.filter(code => code !== candidate.code))} /><span><strong>{candidate.code} · {candidate.title}</strong><span className="mt-1 block text-xs text-[#596273]">{candidate.priorityEvidence.map(item => `«${item.term}» en ${item.source} (${item.kind === 'query' ? `consulta ${item.query}` : 'perfil'})`).join(' · ')}</span></span></span>
            </label>)}
          </div>}
        </div>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {running ? <button type="button" onClick={() => void processBatch()} disabled={busy || !pilot.pending} className="min-h-10 rounded-lg bg-[#5636D9] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Procesando…' : `Procesar lote ${pilot.currentBatch ?? ''} (${pilot.pending} pendientes)`}</button> : <button type="button" onClick={() => void startBatch()} disabled={busy || !pilot || !previewReady || selectedCodes.length === 0 || pilot.remainingCapacity <= 0} className="min-h-10 rounded-lg bg-[#5636D9] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Preparando…' : `Preparar lote temático (${selectedCodes.length})`}</button>}
          <button type="button" onClick={() => void refresh()} disabled={busy} className="min-h-10 rounded-lg border border-[#DCE1EA] px-4 py-2 text-sm font-semibold text-[#171A24] disabled:opacity-50">Actualizar estado</button>
          <span className="text-xs text-[#737D91]">{pilot?.message ?? 'Cuota compartida activa; sin continuidad automática.'}</span>
        </div>
      </article>
      {pilot?.lastBatch && <article className="rounded-xl border border-[#E1E4EA] bg-white p-5 sm:p-6"><h2 className="text-lg font-semibold">Último lote #{pilot.lastBatch.number}</h2><p className="mt-1 text-sm text-[#596273]">{pilot.lastBatch.status} · {pilot.lastBatch.count} licitaciones · {pilot.lastBatch.requests} consultas · cobertura {pilot.lastBatch.coverageBefore}% → {pilot.lastBatch.coverageAfter ?? 'en curso'}%</p><ul className="mt-4 divide-y divide-[#E1E4EA]">{pilot.lastBatch.results.map(item => <li key={item.code} className="py-3"><strong className="text-sm">{item.code} · {item.title}</strong><p className="mt-1 text-xs text-[#596273]">{item.status}{item.error ? ` · ${item.error}` : ''} · +{item.newItems} partidas</p></li>)}</ul></article>}
    </section>
  );
}
