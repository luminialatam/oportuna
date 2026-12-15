import { DropdownSelect } from './DropdownSelect';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowRight, Bookmark, BookmarkCheck, Check, Circle, LayoutDashboard, List, LoaderCircle, RotateCcw, Search, Star } from 'lucide-react';
import { matchesOpportunitySearch } from './opportunitySearch.js';
import { OPPORTUNITY_FEED_FILTERS, opportunityAmountLabel, opportunityPrimaryFacts } from './opportunityPresentation';

type Filter = 'recommended' | 'unread' | 'discarded';
type Item = {
  codigo_externo: string;
  nombre: string | null;
  codigo_estado: number | null;
  fecha_cierre: string | null;
  organismo: string | null;
  monto_estimado: number | string | null;
  monto_estado?: 'published' | 'not_public' | 'source_missing' | 'unverified' | string;
  moneda: string | null;
  region?: string | null;
  score?: number | null;
  level?: string | null;
  productName?: string | null;
  matchReasons?: string[];
  matchKind?: 'exact_phrase' | 'catalog_context' | 'term_match' | 'exploratory';
  explanation?: string;
  matchedTerms?: string[];
  matchedCategories?: string[];
  matchedProfileTerms?: string[];
  preferredRegion?: string | null;
  exclusionsChecked?: boolean;
  exclusionTermsChecked?: number;
  evidence?: Array<{ source: string; text: string; matchedTerms?: string[] }>;
  readAt?: string | null;
  dismissedAt?: string | null;
  firstRecommendedAt?: string | null;
  trackingCreatedAt?: string | null;
  trackingId?: number | null;
  trackingState?: string | null;
};
type Feed = { configured: boolean; total: number; high?: number; medium?: number; closingSoon?: number; items: Item[] };
type Counts = Record<Filter, number | null>;

const chileDate = (value: string | null) => {
  if (!value) return 'Cierre no informado';
  const dateOnly = /^(\d{4}-\d{2}-\d{2})$/.exec(value);
  const parsed = new Date(dateOnly ? `${dateOnly[1]}T12:00:00Z` : value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isNaN(parsed.getTime()) ? 'Cierre no informado' : new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: 'short', year: 'numeric' }).format(parsed);
};
const matchLevelName: Record<string, string> = { high: 'Alta', medium: 'Media', exploratory: 'Exploratoria' };
const matchKindName: Record<string, string> = { exact_phrase: 'Frase exacta', catalog_context: 'Catálogo y contexto', term_match: 'Términos del catálogo', exploratory: 'Coincidencia exploratoria' };
const initialCounts: Counts = { recommended: null, unread: null, discarded: null };
const isRecentlyRecommended = (value: string | null | undefined) => {
  if (!value) return false;
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const timestamp = new Date(normalized).getTime();
  return Number.isFinite(timestamp) && timestamp <= Date.now() && Date.now() - timestamp <= 7 * 24 * 60 * 60 * 1000;
};
const dateTime = (value: string | null | undefined) => {
  if (!value) return 'Fecha no disponible';
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', dateStyle: 'medium', timeStyle: 'short' }).format(date) : 'Fecha no disponible';
};

export function OpportunityResultsToolbar({
  loading,
  error,
  count,
  total,
  indexedMode,
  empty,
  view,
  onViewChange,
}: {
  loading: boolean;
  error: string;
  count: number;
  total: number;
  indexedMode: boolean;
  empty: boolean;
  view: 'list' | 'board';
  onViewChange: (view: 'list' | 'board') => void;
}) {
  const label = loading
    ? indexedMode ? 'Buscando coincidencias…' : 'Cargando oportunidades…'
    : error
      ? indexedMode ? 'Búsqueda no disponible' : 'Oportunidades no disponibles'
      : empty
        ? 'No hay oportunidades para mostrar'
        : `Mostrando ${count} de ${total} ${indexedMode ? 'licitaciones vigentes' : 'oportunidades'}`;

  return <div className="opportunity-results-toolbar">
    <span className="opportunity-result-count" aria-live="polite" title={label}>{label}</span>
    <div className="opportunity-view-toggle" role="group" aria-label="Vista de oportunidades">
      <button type="button" aria-pressed={view === 'board'} onClick={() => onViewChange('board')}><LayoutDashboard size={16}/>Tablero</button>
      <button type="button" aria-pressed={view === 'list'} onClick={() => onViewChange('list')}><List size={16}/>Lista</button>
    </div>
  </div>;
}

export function OpportunityInbox({
  csrfToken,
  onOpen,
  onSave,
  canManage = true,
}: {
  csrfToken: string;
  onOpen: (code: string) => void;
  onSave: (code: string) => Promise<boolean>;
  canManage?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>('recommended');
  const [view, setView] = useState<'list' | 'board'>('list');
  const [items, setItems] = useState<Item[]>([]);
  const [counts, setCounts] = useState<Counts>(initialCounts);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState('');
  const [savingCode, setSavingCode] = useState('');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkReport, setBulkReport] = useState<Array<{ code: string; ok: boolean; error?: string }> | null>(null);
  const [teamMembers, setTeamMembers] = useState<Array<{ id: number; name: string }>>([]);
  const [assignmentUserId, setAssignmentUserId] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const requestId = useRef(0);
  const searchRequestId = useRef(0);
  const [indexedItems, setIndexedItems] = useState<Item[] | null>(null);
  const [indexedTotal, setIndexedTotal] = useState(0);
  const [indexedLoading, setIndexedLoading] = useState(false);
  const [indexedError, setIndexedError] = useState('');

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 45_000);
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/company/opportunities?filter=${filter}`, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
      const contentType = response.headers.get('content-type') || '';
      let data: Feed | null = null;
      if (contentType.includes('application/json')) {
        data = await response.json() as Feed;
      } else {
        await response.text();
      }
      if (!response.ok) throw new Error(data && (data as any).error ? (data as any).error : `No se pudieron cargar las oportunidades (HTTP ${response.status}).`);
      if (!data || !Array.isArray(data.items)) throw new Error('La respuesta del servidor no contiene una lista válida de oportunidades. Inténtalo nuevamente.');
      if (currentRequest !== requestId.current) return;
      const loadedItems = data.items;
      setItems(loadedItems);
      setConfigured(data.configured !== false);
      const total = Number.isFinite(Number(data.total)) ? Number(data.total) : loadedItems.length;
      setCounts(current => ({
        ...current,
        [filter]: total,
        ...(filter === 'recommended' ? { unread: loadedItems.filter(item => !item.readAt).length } : {}),
        ...(filter === 'unread' ? { unread: total } : {}),
        ...(filter === 'discarded' ? { discarded: total } : {}),
      }));
    } catch (cause) {
      if (currentRequest === requestId.current) setError(cause instanceof DOMException && cause.name === 'AbortError'
        ? 'La consulta está tardando más de lo esperado. Puedes volver a intentarlo.'
        : cause instanceof Error ? cause.message : 'No se pudieron cargar las oportunidades.');
    } finally {
      window.clearTimeout(timeout);
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [filter]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener('oportuna:refresh-opportunities', refresh);
    return () => window.removeEventListener('oportuna:refresh-opportunities', refresh);
  }, [load]);
  useEffect(() => { setSelectedCodes([]); setBulkReport(null); }, [filter, query]);

  useEffect(() => {
    const text = query.trim();
    const currentRequest = ++searchRequestId.current;
    if (text.length < 2) {
      setIndexedItems(null);
      setIndexedTotal(0);
      setIndexedLoading(false);
      setIndexedError('');
      return;
    }
    setIndexedItems(null);
    setIndexedTotal(0);
    setIndexedLoading(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setIndexedLoading(true);
      setIndexedError('');
      try {
        const response = await fetch('/api/company/opportunities/search', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
          body: JSON.stringify({ query: text, page: 1, pageSize: 50 }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'No se pudo buscar en las partidas indexadas.');
        if (currentRequest !== searchRequestId.current) return;
        const results = Array.isArray(data.items) ? data.items : [];
        setIndexedItems(results.map((result: any) => ({
          ...result,
          score: Number(result.compatibility ?? 0),
          level: result.matchLevel,
          matchedTerms: result.matchedKeywords ?? [],
          evidence: result.evidence ?? [],
          matchKind: result.matchSources?.includes('partidas indexadas') ? 'term_match' : result.matchLevel === 'exploratory' ? 'exploratory' : 'exact_phrase',
        })));
        setIndexedTotal(Number(data.total) || 0);
      } catch (cause) {
        if (currentRequest !== searchRequestId.current) return;
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
          setIndexedError(cause instanceof Error ? cause.message : 'No se pudo buscar en las partidas indexadas.');
          setIndexedItems([]);
          setIndexedTotal(0);
        }
      } finally {
        if (currentRequest === searchRequestId.current) setIndexedLoading(false);
      }
    }, 300);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [query, csrfToken]);

  const visibleItems = useMemo(() => {
    if (query.trim().length >= 2) return indexedItems ?? [];
    return items.filter(item => matchesOpportunitySearch(item, query));
  }, [items, query, indexedItems]);
  const indexedMode = query.trim().length >= 2;

  const updateKnownCounts = (item: Item, action: 'discard' | 'restore' | 'read') => {
    setCounts(current => {
      const next = { ...current };
      if (action === 'discard') {
        if (next.recommended != null) next.recommended = Math.max(0, next.recommended - 1);
        if (!item.readAt && next.unread != null) next.unread = Math.max(0, next.unread - 1);
        if (next.discarded != null) next.discarded += 1;
      } else if (action === 'restore') {
        if (next.discarded != null) next.discarded = Math.max(0, next.discarded - 1);
        if (next.recommended != null) next.recommended += 1;
        if (!item.readAt && next.unread != null) next.unread += 1;
      } else if (next.unread != null) next.unread = Math.max(0, next.unread - 1);
      return next;
    });
  };

  const setDiscarded = async (item: Item, restore: boolean) => {
    const code = item.codigo_externo;
    setBusyCode(code);
    setError('');
    try {
      const response = await fetch(`/api/company/opportunities/${encodeURIComponent(code)}/discard`, {
        method: restore ? 'DELETE' : 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': csrfToken },
      });
      const data = response.status === 204 ? {} : await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo actualizar la oportunidad.');
      updateKnownCounts(item, restore ? 'restore' : 'discard');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar la oportunidad.');
    } finally {
      setBusyCode('');
    }
  };

  const markRead = async (item: Item) => {
    const code = item.codigo_externo;
    setBusyCode(code);
    setError('');
    try {
      const response = await fetch(`/api/company/opportunities/${encodeURIComponent(code)}/read`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': csrfToken },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'No se pudo marcar como leída.');
      }
      updateKnownCounts(item, 'read');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo marcar como leída.');
    } finally {
      setBusyCode('');
    }
  };

  const toggleTracking = async (item: Item) => {
    const code = item.codigo_externo;
    setSavingCode(code);
    setError('');
    try {
      if (item.trackingId) {
        const response = await fetch(`/api/company/tracking/${item.trackingId}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'X-CSRF-Token': csrfToken } });
        const body = response.status === 204 ? {} : await response.json();
        if (!response.ok) throw new Error(body.error || 'No se pudo quitar de Seguimiento.');
      } else if (!await onSave(code)) return;
      window.dispatchEvent(new Event('oportuna:refresh-opportunities'));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar Seguimiento.');
    } finally {
      setSavingCode('');
    }
  };

  const runBulk = async (action: 'read' | 'discard' | 'restore' | 'assign') => {
    const codes = visibleItems.map(item => item.codigo_externo).filter(code => selectedCodes.includes(code));
    if (!codes.length) return;
    const actionLabel = { read: 'marcar como leídas', discard: 'descartar', restore: 'recuperar', assign: 'asignar responsable a' }[action];
    if (!window.confirm(`¿${actionLabel} ${codes.length} oportunidades seleccionadas?`)) return;
    setBulkBusy(true); setBulkError(''); setBulkReport(null);
    try {
      const response = await fetch('/api/company/opportunities/bulk', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify({ codes, action, ...(action === 'assign' ? { assignedUserId: assignmentUserId ? Number(assignmentUserId) : null } : {}) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'No se pudo completar la acción masiva.');
      setBulkReport(body.results ?? []); setSelectedCodes([]); await load();
    } catch (cause) { setBulkError(cause instanceof Error ? cause.message : 'No se pudo completar la acción masiva.'); }
    finally { setBulkBusy(false); }
  };
  const loadTeamMembers = async () => {
    setBulkError('');
    try { const response = await fetch('/api/company/team-members', { credentials: 'same-origin' }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'No se pudo cargar el equipo.'); setTeamMembers(body.members ?? []); }
    catch (cause) { setBulkError(cause instanceof Error ? cause.message : 'No se pudo cargar el equipo.'); }
  };

  const levelFor = (item: Item) => matchLevelName[item.level ?? ''] ?? 'Coincidencia no informada';

  const loadingSkeleton = <div role="status" aria-live="polite" aria-label="Cargando oportunidades" className={`opportunity-skeletons ${view === 'list' ? 'is-list' : 'is-board'}`}>
    <span className="sr-only">Cargando licitaciones</span>
    {Array.from({ length: 5 }, (_, index) => view === 'list' ? <div className="opportunity-skeleton-row" key={index} aria-hidden="true"><i/><span><b/><b/><b/></span><div className="opportunity-skeleton-meta"><em/><em/></div><div className="opportunity-skeleton-actions"><em/><em/></div></div> : <div className="opportunity-skeleton-card" key={index} aria-hidden="true"><b/><i/><i/><span/><span/><em/></div>)}
  </div>;

  return <section className="opportunity-inbox" aria-labelledby="opportunities-title">
    <header className="opportunity-page-header">
      <div className="opportunity-heading-copy">
        <p className="opportunity-eyebrow">Explorar</p>
        <h1 id="opportunities-title">Oportunidades</h1>
        <p>Revisa las coincidencias del catálogo de tu empresa y decide cuáles seguir.</p>
      </div>
      <label className="opportunity-search">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Buscar oportunidades</span>
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar en nombre, código, organismo o partidas" />
        <button type="button" onClick={() => setQuery('')} disabled={!query} aria-label="Limpiar búsqueda">×</button>
      </label>
    </header>

    {!indexedMode && <div className="opportunity-filter-tabs" role="group" aria-label="Filtrar oportunidades">
      {OPPORTUNITY_FEED_FILTERS.map(option => <button key={option.id} type="button" aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>
        <span>{option.label}</span><span className="opportunity-tab-count" aria-label={counts[option.id] == null ? 'Conteo aún no cargado' : `${counts[option.id]} oportunidades`}>{counts[option.id] == null ? '—' : counts[option.id]}</span>
      </button>)}
    </div>}

    <OpportunityResultsToolbar
      loading={indexedMode ? indexedLoading : loading}
      error={indexedMode ? indexedError : error}
      count={visibleItems.length}
      total={indexedMode ? indexedTotal : counts[filter] ?? items.length}
      indexedMode={indexedMode}
      empty={!indexedLoading && !loading && !indexedError && !error && visibleItems.length === 0}
      view={view}
      onViewChange={setView}
    />

    {(indexedMode ? indexedLoading : loading) ? loadingSkeleton
      : (indexedMode ? indexedError : error) ? <div role="alert" className="opportunity-state opportunity-state-error"><Circle size={25} /><b>{indexedMode ? 'No pudimos buscar en el índice' : 'No pudimos cargar las oportunidades'}</b><span>{indexedMode ? indexedError : error}</span><button type="button" onClick={() => indexedMode ? setQuery(current => `${current} `) : void load()}>Reintentar</button></div>
      : !indexedMode && !configured && filter !== 'discarded' ? <div className="opportunity-state"><Star size={24} /><b>Configura el catálogo de tu empresa</b><span>Al agregar productos y servicios, Leasy podrá buscar coincidencias reales en las licitaciones indexadas.</span></div>
      : !indexedMode && items.length === 0 ? <div className="opportunity-state opportunity-state-empty"><span className="opportunity-state-icon"><Circle size={24} /></span><b>{filter === 'unread' ? 'No tienes oportunidades sin leer' : filter === 'discarded' ? 'No hay oportunidades descartadas' : 'No hay recomendaciones disponibles'}</b><span>{filter === 'recommended' ? 'No encontramos coincidencias para el catálogo y las preferencias de tu empresa en este momento.' : 'Cuando cambie este estado, las oportunidades aparecerán aquí.'}</span></div>
      : visibleItems.length === 0 ? <div className="opportunity-state opportunity-state-empty"><span className="opportunity-state-icon"><Search size={24} /></span><b>No hay resultados para esta búsqueda</b><span>Prueba con palabras del nombre, código, organismo o partidas.</span><button type="button" onClick={() => setQuery('')}>Limpiar búsqueda</button></div>
      : <>
        {query && <p className="opportunity-results-summary" aria-live="polite">{indexedMode ? 'Búsqueda directa en nombre, descripción oficial y partidas indexadas. Solo se muestran licitaciones vigentes.' : 'Escribe al menos dos caracteres para buscar en todo el índice. La búsqueda por código exacto sigue disponible.'}</p>}
        {canManage && <div className="opportunity-bulk-toolbar" aria-label="Acciones masivas">
          <label><input type="checkbox" checked={visibleItems.length > 0 && visibleItems.slice(0, 100).every(item => selectedCodes.includes(item.codigo_externo))} onChange={event => setSelectedCodes(event.target.checked ? [...new Set([...selectedCodes, ...visibleItems.slice(0, 100).map(item => item.codigo_externo)])].slice(0, 100) : selectedCodes.filter(code => !visibleItems.slice(0, 100).some(item => item.codigo_externo === code)))}/> Seleccionar visibles, máx. 100 ({selectedCodes.filter(code => visibleItems.some(item => item.codigo_externo === code)).length})</label>
          <button type="button" disabled={!selectedCodes.length || bulkBusy} onClick={() => void runBulk('read')}>Marcar leídas</button>
          {filter === 'discarded' ? <button type="button" disabled={!selectedCodes.length || bulkBusy} onClick={() => void runBulk('restore')}>Recuperar</button> : <button type="button" disabled={!selectedCodes.length || bulkBusy} onClick={() => void runBulk('discard')}>Descartar</button>}
          <DropdownSelect aria-label="Responsable para asignación masiva" value={assignmentUserId} onFocus={() => { if (!teamMembers.length) void loadTeamMembers(); }} onChange={event => setAssignmentUserId(event.target.value)}><option value="">Sin responsable</option>{teamMembers.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</DropdownSelect>
          <button type="button" disabled={!selectedCodes.length || bulkBusy} onClick={() => void runBulk('assign')}>Asignar</button>
          {bulkBusy && <span role="status">Procesando {selectedCodes.length} oportunidades…</span>}
          {bulkError && <span role="alert">{bulkError}</span>}
          {bulkReport && <span role="status">Resultado: {bulkReport.filter(row => row.ok).length} correctas y {bulkReport.filter(row => !row.ok).length} con error.{bulkReport.filter(row => !row.ok).map(row => <small key={row.code} className="block">{row.code}: {row.error}</small>)}</span>}
        </div>}
        {view === 'board' ? <div className="opportunity-card-grid">
          {visibleItems.map(item => {
            const isUnread = !item.readAt;
            const isNew = isUnread && isRecentlyRecommended(item.firstRecommendedAt);
            const reasons = Array.isArray(item.matchReasons) ? item.matchReasons : [];
            const selected = selectedCodes.includes(item.codigo_externo);
            const primaryFacts = opportunityPrimaryFacts(item);
            const normalizedCode = String(item.codigo_externo ?? '').toUpperCase();
            const modality = /(?:^|-)COT\d*$/.test(normalizedCode) ? 'Compra Ágil'
              : /(?:^|-)CM\d*$/.test(normalizedCode) ? 'Convenio Marco'
                : /(?:^|-)L(?:1|E|P|Q|R|S)\d*$/.test(normalizedCode) ? 'Licitación Pública' : 'Modalidad no informada';
            return <article key={item.codigo_externo} className="opportunity-card">
              <header className="opportunity-card-header">
                <div className="opportunity-card-copy">
                  <div className="opportunity-card-topline">
                    {canManage && <input type="checkbox" aria-label={'Seleccionar ' + item.codigo_externo} disabled={!selected && selectedCodes.length >= 100} checked={selected} onChange={event => setSelectedCodes(current => event.target.checked ? [...new Set([...current, item.codigo_externo])] : current.filter(code => code !== item.codigo_externo))}/>}
                    <span className="opportunity-card-modality">{modality}</span>
                    <span className="opportunity-card-code">{item.codigo_externo || 'Código no informado'}</span>
                  </div>
                  <h2>{item.nombre || 'Nombre no informado'}</h2>
                  <p className="opportunity-card-buyer">{primaryFacts.buyer}</p>
                  <p className="opportunity-card-location">{item.region || 'Región no informada'}</p>
                </div>
                {filter !== 'discarded' && <div className="opportunity-card-badges">
                  {isNew && <span className="opportunity-read-badge is-unread">Nueva</span>}
                  <span className={`opportunity-match-badge level-${item.level || 'unknown'}`}>{typeof item.score === 'number' ? `${Math.round(item.score)} pts · ` : ''}{levelFor(item)}</span>
                </div>}
              </header>

              <div className="opportunity-card-lower">
                {filter !== 'discarded' && <section className="opportunity-reason">
                  <div className="opportunity-card-section-label">Evidencia de coincidencia</div>
                  <p>{item.evidence?.[0] ? <><b>{item.productName ? `${item.productName} · ` : ''}{item.evidence[0].source}:</b> “{item.evidence[0].text}”</> : reasons[0] || item.explanation || 'Evidencia breve no disponible; abre la ficha para revisar los datos.'}</p>
                </section>}
                <dl className="opportunity-facts">
                  <div><dt>Cierre</dt><dd>{primaryFacts.close ? chileDate(primaryFacts.close) : 'No informado'}</dd></div>
                  {primaryFacts.amount && <div><dt>Monto estimado</dt><dd>{primaryFacts.amount}</dd></div>}
                </dl>
              </div>

              {filter !== 'discarded' && <details className="opportunity-card-analysis">
                <summary><span>Ver análisis completo</span><span>{item.evidence?.length ? item.evidence.length + ' evidencias' : 'Detalles'}</span></summary>
                <div className="opportunity-match-explanation">
                  <div className="opportunity-match-explanation-heading"><b>{matchKindName[item.matchKind ?? ''] ?? (item.level === 'exploratory' ? 'Coincidencia exploratoria' : 'Afinidad textual')}</b><span>{levelFor(item)}</span></div>
                  <p>{item.explanation || (item.level === 'exploratory' ? 'La ficha contiene señales parciales. Revísala antes de considerar que coincide con tu oferta.' : 'La afinidad se calcula con señales del perfil y texto indexado; no predice una adjudicación.')}</p>
                  {item.matchedTerms?.length ? <p><b>Términos encontrados:</b> {item.matchedTerms.join(', ')}</p> : null}
                  {item.matchedCategories?.length ? <p><b>Categoría del catálogo:</b> {item.matchedCategories.join(', ')}</p> : null}
                  {item.matchedProfileTerms?.length ? <p><b>Perfil:</b> {item.matchedProfileTerms.join(', ')}</p> : null}
                  {item.preferredRegion ? <p><b>Región preferida:</b> {item.preferredRegion} <span>(contexto, no suma puntaje)</span></p> : null}
                  {item.evidence?.length ? <ul className="opportunity-evidence" aria-label="Evidencia textual de la coincidencia">{item.evidence.map((entry, index) => <li key={item.codigo_externo + '-' + entry.source + '-' + index}><b>{entry.source}:</b> “{entry.text}”{entry.matchedTerms?.length ? <small>Término literal: {entry.matchedTerms.join(', ')}</small> : null}</li>)}</ul> : null}
                  {item.exclusionsChecked ? <small className="opportunity-exclusion-check">{item.exclusionTermsChecked ? 'Se revisaron ' + item.exclusionTermsChecked + ' términos de exclusión; ninguno coincide con esta ficha.' : 'No hay términos de exclusión configurados para este match.'}</small> : null}
                  <p><b>Región:</b> {item.region || 'No informada'}</p>
                  <div className="opportunity-entry-meta"><span><b>Recomendada:</b> {dateTime(item.firstRecommendedAt)}</span>{item.trackingCreatedAt ? <span><b>Seguimiento:</b> guardada manualmente · {dateTime(item.trackingCreatedAt)}</span> : <span><b>Seguimiento:</b> todavía no guardada</span>}</div>
                </div>
              </details>}

              <div className="opportunity-card-actions">
                {filter === 'discarded' ? <button type="button" className="opportunity-secondary-action" disabled={busyCode === item.codigo_externo} onClick={() => void setDiscarded(item, true)}>{busyCode === item.codigo_externo ? <LoaderCircle size={14} className="spin" /> : <RotateCcw size={14} />} Recuperar</button> : isUnread ? <button type="button" className="opportunity-secondary-action" disabled={busyCode === item.codigo_externo} onClick={() => void markRead(item)}>{busyCode === item.codigo_externo ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} Marcar leída</button> : <button type="button" className="opportunity-read-action" disabled title="Esta oportunidad ya está marcada como leída"><Check size={14} /> Leída</button>}
                {filter !== 'discarded' && <button type="button" className="opportunity-secondary-action" disabled={busyCode === item.codigo_externo} onClick={() => void setDiscarded(item, false)}><Archive size={14} /> Descartar</button>}
                <button type="button" className="opportunity-secondary-action" disabled={savingCode === item.codigo_externo} onClick={() => void toggleTracking(item)}>{savingCode === item.codigo_externo ? <LoaderCircle size={14} className="spin" /> : item.trackingId ? <BookmarkCheck size={14} /> : <Bookmark size={14} />} {item.trackingId ? 'Quitar de Seguimiento' : 'Guardar en Seguimiento'}</button>
                <button type="button" className="opportunity-primary-action" onClick={() => onOpen(item.codigo_externo)}>Ver ficha <ArrowRight size={14} /></button>
              </div>
            </article>;
          })}
        </div> : <div className="opportunity-list-view">
          {visibleItems.map(item => <article className={`opportunity-list-row${canManage ? ' has-select' : ''}`} key={item.codigo_externo}>
            {canManage && <input type="checkbox" aria-label={`Seleccionar ${item.codigo_externo}`} checked={selectedCodes.includes(item.codigo_externo)} onChange={event => setSelectedCodes(current => event.target.checked ? [...new Set([...current, item.codigo_externo])] : current.filter(code => code !== item.codigo_externo))}/>}
            <div className="opportunity-list-main"><b>{item.nombre || 'Nombre no informado'}</b><small>{item.codigo_externo}</small>{item.evidence?.[0] ? <small><b>{item.evidence[0].source}:</b> “{item.evidence[0].text}”</small> : null}</div>
            <span className="opportunity-list-organism"><small>Organismo</small>{item.organismo || 'Organismo no informado'}</span>
            <span className="opportunity-match-badge opportunity-list-badge">{typeof item.score === 'number' ? `${Math.round(item.score)} pts · ` : ''}{levelFor(item)}</span>
            <span className="opportunity-list-close">{item.fecha_cierre ? chileDate(item.fecha_cierre) : 'Cierre no informado'}{item.monto_estado || item.monto_estimado != null ? <small>{opportunityAmountLabel(item)}</small> : null}</span>
            <div className="opportunity-list-actions"><button type="button" className={`opportunity-list-save${item.trackingId ? ' is-saved' : ''}`} onClick={() => void toggleTracking(item)} disabled={savingCode === item.codigo_externo} aria-pressed={Boolean(item.trackingId)} aria-label={`${item.trackingId ? 'Quitar de Seguimiento' : 'Guardar en Seguimiento'}: ${item.nombre || item.codigo_externo}`} title={item.trackingId ? 'Quitar de Seguimiento' : 'Guardar en Seguimiento'}>{savingCode === item.codigo_externo ? <LoaderCircle size={17} className="spin" /> : item.trackingId ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}</button><button type="button" onClick={() => onOpen(item.codigo_externo)}>Ver ficha <ArrowRight size={14}/></button></div>
          </article>)}
        </div>}
      </>}
  </section>;
}
