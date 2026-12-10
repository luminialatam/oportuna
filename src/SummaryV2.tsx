import { useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowRight, BarChart3, Building2, CalendarDays, CheckCircle2,
  Clock3, Database, LoaderCircle, Search, Settings2, Sparkles,
} from 'lucide-react';

type Summary = {
  total: number;
  ultimaSincronizacion: {
    fechaConsultada?: string | null; estado?: string | null; totalRecibidos?: number | null;
    totalInsertados?: number | null; totalActualizados?: number | null; startedAt?: string | null;
  } | null;
};
type Tracking = { counts?: Record<string, number> };
type SyncRun = {
  id: number; source?: string; fecha?: string | null; estado?: string; totalRecibidos?: number | null;
  totalInsertados?: number | null; totalActualizados?: number | null; startedAt?: string | null; finishedAt?: string | null;
};
type Props = {
  summary: Summary | null;
  companyName: string;
  userName: string;
  isAdmin: boolean;
  onNavigate: (section: string) => void;
  onSearch: (query: string) => void;
};

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', signal });
  const body = await response.text();
  let data: any;
  try { data = body ? JSON.parse(body) : {}; }
  catch { throw new Error('El servidor devolvió una respuesta que no se pudo leer.'); }
  if (!response.ok) throw new Error(data?.error || 'No se pudo cargar esta información.');
  return data as T;
}

const numberFmt = new Intl.NumberFormat('es-CL');
const parseDate = (value: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value.replace(' ', 'T'));
const dateFmt = (value?: string | null) => value
  ? new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', dateStyle: 'medium', timeStyle: 'short' }).format(parseDate(value))
  : 'No disponible';
const shortDateFmt = (value?: string | null) => value
  ? new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: 'short' }).format(parseDate(value))
  : '—';

function MetricCard({ icon: Icon, label, value, note, tone, onClick }: {
  icon: typeof Database; label: string; value: string; note: string; tone: string; onClick?: () => void;
}) {
  const content = <>
    <span className={`summary-v2-icon ${tone}`}><Icon size={18} /></span>
    <span className="summary-v2-metric-copy"><span>{label}</span><strong>{value}</strong><small>{note}</small></span>
    {onClick && <ArrowRight className="summary-v2-metric-arrow" size={17} />}
  </>;
  return onClick
    ? <button className="summary-v2-metric summary-v2-metric-link" onClick={onClick} type="button">{content}</button>
    : <article className="summary-v2-metric">{content}</article>;
}

function SyncLineChart({ runs }: { runs: SyncRun[] }) {
  const points = useMemo(() => [...runs].reverse().filter((run) => run.totalRecibidos != null && String(run.totalRecibidos).trim() !== '' && Number.isFinite(Number(run.totalRecibidos))), [runs]);
  if (points.length < 2) return <div className="summary-v2-chart-empty">Aún no hay suficientes sincronizaciones registradas para mostrar una evolución.</div>;
  const values = points.map((item) => Number(item.totalRecibidos));
  const min = Math.min(...values); const max = Math.max(...values); const range = Math.max(1, max - min);
  const coords = values.map((value, index) => ({
    x: 24 + (index * 752) / Math.max(1, values.length - 1),
    y: 154 - ((value - min) / range) * 112,
  }));
  const line = coords.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const area = `${line} L ${coords.at(-1)!.x} 166 L ${coords[0].x} 166 Z`;
  return <>
    <div className="summary-v2-chart-legend"><i /> Registros recibidos por ejecución</div>
    <svg className="summary-v2-chart" viewBox="0 0 800 190" role="img" aria-label="Registros recibidos por sincronización">
      {[42, 82, 122, 162].map((y) => <line key={y} x1="24" x2="776" y1={y} y2={y} className="summary-v2-gridline" />)}
      <path d={area} className="summary-v2-area" />
      <path d={line} className="summary-v2-line" />
      {coords.map((point, index) => <circle key={points[index].id} cx={point.x} cy={point.y} r="3.5" className="summary-v2-point"><title>{`${shortDateFmt(points[index].startedAt || points[index].fecha)}: ${numberFmt.format(values[index])} recibidos`}</title></circle>)}
    </svg>
    <div className="summary-v2-chart-axis"><span>{shortDateFmt(points[0].startedAt || points[0].fecha)}</span><span>{shortDateFmt(points.at(-1)?.startedAt || points.at(-1)?.fecha)}</span></div>
  </>;
}

export function SummaryV2({ summary, companyName, userName, isAdmin, onNavigate, onSearch }: Props) {
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [trackingError, setTrackingError] = useState('');
  const [runs, setRuns] = useState<SyncRun[] | null>(null);
  const [runsError, setRunsError] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void Promise.allSettled([
      getJson<Tracking>('/api/company/tracking', controller.signal),
      getJson<{ items?: SyncRun[] }>('/api/sync/history?page=1&pageSize=20', controller.signal),
    ]).then(([trackingResult, runsResult]) => {
      if (controller.signal.aborted) return;
      if (trackingResult.status === 'fulfilled') { setTracking(trackingResult.value); setTrackingError(''); }
      else setTrackingError(trackingResult.reason instanceof Error ? trackingResult.reason.message : 'No se pudo cargar el seguimiento.');
      if (runsResult.status === 'fulfilled') { setRuns(Array.isArray(runsResult.value.items) ? runsResult.value.items : []); setRunsError(''); }
      else setRunsError(runsResult.reason instanceof Error ? runsResult.reason.message : 'No se pudo cargar el historial.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const counts = tracking?.counts;
  const saved = Number(counts?.saved ?? 0);
  const evaluating = Number(counts?.evaluating ?? 0);
  const preparing = Number(counts?.preparing_offer ?? 0);
  const active = saved + evaluating + preparing;
  const dayLabel = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const greeting = new Date().toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', hour12: false });
  const salutation = Number(greeting) < 12 ? 'Buenos días' : Number(greeting) < 19 ? 'Buenas tardes' : 'Buenas noches';
  const latest = summary?.ultimaSincronizacion;
  const activity = (runs ?? []).slice(0, 5);

  return <div className="summary-v2-page">
    <header className="summary-v2-welcome">
      <div>
        <div className="summary-v2-context"><span><Building2 size={14} />{companyName || 'Empresa activa'}</span><span><CalendarDays size={14} />{dayLabel}</span></div>
        <h1>{salutation}, {userName || 'equipo'} <span aria-hidden="true">👋</span></h1>
        <p>El estado de tu seguimiento y de las sincronizaciones del índice local.</p>
      </div>
      {isAdmin && <button className="summary-v2-secondary" onClick={() => onNavigate('Configuración')} type="button"><Settings2 size={16} /> Configuración</button>}
    </header>

    <section className="summary-v2-metrics" aria-label="Indicadores de seguimiento">
      <MetricCard icon={Sparkles} label="Oportunidades activas" value={loading ? '…' : trackingError ? 'No disponible' : numberFmt.format(active)} note="Guardadas, en evaluación o preparación" tone="blue" onClick={() => onNavigate('Seguimiento')} />
      <MetricCard icon={CalendarDays} label="Cierres próximos" value="No disponible" note="El resumen actual no entrega este conteo" tone="violet" onClick={() => onNavigate('Calendario')} />
      <MetricCard icon={Activity} label="Ofertas en preparación" value={loading ? '…' : trackingError ? 'No disponible' : numberFmt.format(preparing)} note="Estado registrado en Seguimiento" tone="teal" onClick={() => onNavigate('Seguimiento')} />
      <MetricCard icon={Clock3} label="Pendientes de decisión" value={loading ? '…' : trackingError ? 'No disponible' : numberFmt.format(saved + evaluating)} note="Guardadas o en evaluación" tone="slate" onClick={() => onNavigate('Seguimiento')} />
    </section>

    {trackingError && <p className="summary-v2-source-error" role="status">No se cargaron los indicadores de seguimiento: {trackingError}</p>}

    <section className="summary-v2-panel summary-v2-evolution" aria-labelledby="summary-v2-evolution-title">
      <div className="summary-v2-panel-heading"><div><span className="summary-v2-heading-icon blue"><BarChart3 size={18} /></span><div><h2 id="summary-v2-evolution-title">Evolución de sincronizaciones</h2><p>Datos recibidos en cada ejecución registrada</p></div></div><span className="summary-v2-period">Últimas 20 ejecuciones</span></div>
      {runsError ? <p className="summary-v2-source-error" role="status">No se pudo cargar el historial: {runsError}</p> : runs === null ? <div className="summary-v2-chart-empty"><LoaderCircle className="spin" size={18} /> Cargando historial…</div> : <SyncLineChart runs={activity.length ? runs : []} />}
    </section>

    <section className="summary-v2-metrics summary-v2-index" aria-label="Estado del índice">
      <MetricCard icon={Database} label="Índice local" value={summary ? numberFmt.format(summary.total) : 'No disponible'} note="Licitaciones en la copia local" tone="blue" />
      <MetricCard icon={CheckCircle2} label="Recibidas" value={latest?.totalRecibidos == null ? 'No disponible' : numberFmt.format(latest.totalRecibidos)} note="Última ejecución registrada" tone="violet" />
      <MetricCard icon={Activity} label="Incorporadas" value={latest?.totalInsertados == null ? 'No disponible' : numberFmt.format(latest.totalInsertados)} note={latest?.totalActualizados == null ? 'Actualizadas: No disponible' : `Actualizadas: ${numberFmt.format(latest.totalActualizados)}`} tone="teal" />
      <MetricCard icon={Clock3} label="Última sincronización" value={latest?.startedAt || latest?.fechaConsultada ? dateFmt(latest.startedAt || latest.fechaConsultada) : 'No disponible'} note={latest?.estado ? `Estado: ${latest.estado}` : 'Sin ejecución disponible'} tone="slate" />
    </section>

    <form className="summary-v2-search" role="search" onSubmit={(event) => { event.preventDefault(); if (query.trim()) onSearch(query.trim()); }}>
      <span className="summary-v2-search-icon"><Search size={18} /></span>
      <div className="summary-v2-search-copy"><strong>Encuentra oportunidades para tu negocio</strong><span>Busca en las licitaciones del índice local.</span></div>
      <input aria-label="Buscar licitaciones" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Título, organismo o código…" minLength={2} required />
      <button type="submit"><Search size={16} /> Buscar</button>
    </form>

    <section className="summary-v2-bottom-grid">
      <article className="summary-v2-panel summary-v2-activity">
        <div className="summary-v2-panel-heading"><div><span className="summary-v2-heading-icon blue"><Activity size={18} /></span><div><h2>Actividad reciente</h2><p>Sincronizaciones registradas por el sistema</p></div></div>{isAdmin && <button type="button" onClick={() => onNavigate('Configuración')}>Ver historial <ArrowRight size={15} /></button>}</div>
        {runsError ? <p className="summary-v2-empty">Actividad no disponible.</p> : runs === null ? <p className="summary-v2-empty"><LoaderCircle className="spin" size={16} /> Cargando actividad…</p> : activity.length ? <ul className="summary-v2-run-list">{activity.map((run) => <li key={run.id}><span className={`summary-v2-run-status ${run.estado === 'completed' || run.estado === 'success' ? 'ok' : ''}`}><CheckCircle2 size={16} /></span><span className="summary-v2-run-copy"><strong>{run.estado === 'completed' || run.estado === 'success' ? 'Sincronización completada' : `Sincronización: ${run.estado || 'estado no disponible'}`}</strong><small>{dateFmt(run.startedAt || run.fecha)} · {run.totalRecibidos == null ? 'recibidos —' : `${numberFmt.format(run.totalRecibidos)} recibidos`} · {run.totalInsertados == null ? 'incorporados —' : `${numberFmt.format(run.totalInsertados)} incorporados`} · {run.totalActualizados == null ? 'actualizados —' : `${numberFmt.format(run.totalActualizados)} actualizados`}</small></span></li>)}</ul> : <p className="summary-v2-empty">Aún no hay sincronizaciones registradas.</p>}
      </article>
      <article className="summary-v2-panel summary-v2-modality">
        <div className="summary-v2-panel-heading"><div><span className="summary-v2-heading-icon teal"><Database size={18} /></span><div><h2>Modalidad de compra</h2><p>Distribución del índice local</p></div></div></div>
        <div className="summary-v2-empty">No disponible: el resumen actual no entrega un desglose verificable por modalidad.</div>
        <button className="summary-v2-text-link" type="button" onClick={() => onNavigate('Buscar oportunidades')}>Explorar licitaciones <ArrowRight size={15} /></button>
      </article>
    </section>
  </div>;
}
