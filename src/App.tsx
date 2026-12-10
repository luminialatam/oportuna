import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  Calculator,
  Clock3,
  CreditCard,
  Database,
  ExternalLink,
  FileSearch,
  Filter,
  FlaskConical,
  LayoutDashboard,
  List,
  LoaderCircle,
  LogOut,
  MailPlus,
  Menu,
  Puzzle,
  Search,
  Settings,
  Sparkles,
  Star,
  Shield,
  UserRound,
  Users,
  X,
} from 'lucide-react';

import { CompanyOpportunities, CompanyWorkspace } from './CompanyWorkspace';
import { TrackingWorkspace } from './TrackingWorkspace';
import { AlertNotificationPanel, AlertsPage, type AlertItem, type AlertOverview } from './AlertCenter';
import { AuthGate, EmailVerificationGate, LegacyClaim, type AuthResult } from './AuthGate';
import { CompanyTeamManagement, NoCompanyOnboarding } from './Onboarding';
import { MarketAnalytics } from './MarketAnalytics';
import { SandboxCenter } from './SandboxCenter';
import { EnrichmentAdmin } from './EnrichmentAdmin';
import { ProfilePage, SecurityPage } from './AccountSettings';
import { PlatformUsers } from './PlatformUsers';
import { SubscriptionPage } from './SubscriptionPage';
import { OpportunityInbox } from './OpportunityInbox';
import { MarketPublicoBridge } from './MarketPublicoBridge';
import { OfferPreparationPanel } from './OfferPreparationPanel';
import { PriceBookWorkspace } from './PriceBookWorkspace';
import { AnalyticsWorkspace } from './AnalyticsWorkspace';
import { RevenueDesk } from './RevenueDesk';
import { AIAgentsWorkspace } from './AIAgentsWorkspace';
import { BrandLogo } from './BrandLogo';
import { useLocation, useNavigate } from 'react-router';
import { appLoginPath, appRouteFromReturnTo } from './appRoutes';
import { officialBuyerFacts, officialMilestones, missingOfficialSections } from './tenderDetailFields';
import { SEARCH_FILTER_OPTIONS } from './opportunityPresentation';
import { SummaryV2 } from './SummaryV2';
import { searchAmountLabel, searchMatchEvidence, searchMatchLabel } from './searchResultPresentation';

type Listing = {
  codigo_externo: string;
  nombre: string | null;
  codigo_estado: number | null;
  fecha_cierre: string | null;
  fecha_publicacion?: string | null;
  organismo: string | null;
  monto_estimado: string | number | null;
  moneda: string | null;
};

type Health = { ok: boolean; apiConfigured: boolean; mysql: boolean };
type Summary = {
  total: number;
  estados: { codigoEstado: number | null; total: number }[];
  ultimaSincronizacion: any;
  ultimasLicitaciones: Listing[];
};

const statusNames: Record<number, string> = {
  5: 'Publicada',
  6: 'Cerrada',
  7: 'Desierta',
  8: 'Adjudicada',
  15: 'Revocada',
  18: 'Revocada',
  19: 'Suspendida',
};

const ALERT_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const SESSION_SEEN_KEY = 'oportuna.sessionSeen';
const SECTION_PATHS: Record<string, string> = {
  Resumen: '/',
  'Resumen V2 · vista previa': '/resumen-v2',
  'Buscar oportunidades': '/buscar',
  Oportunidades: '/oportunidades',
  'Plan y suscripción': '/planes',
  'Mercado Público': '/mercado-publico',
  'Agentes IA': '/agentes',
  'Inteligencia de mercado': '/inteligencia-mercado',
  'Analítica': '/inteligencia-mercado/analitica',
  Seguimiento: '/seguimiento',
  Calendario: '/calendario',
  Alertas: '/alertas',
  'Mi empresa': '/empresa',
  'Precios base': '/precios-base',
  'Equipo y accesos': '/equipo',
  'Cuentas de usuario': '/usuarios',
  Configuración: '/configuracion',
  'Mi perfil': '/perfil',
  Seguridad: '/seguridad',
  'Centro de Pruebas': '/centro-de-pruebas',
  'Enriquecimiento de búsqueda': '/herramientas/enriquecimiento',
};
const PATH_SECTIONS = Object.fromEntries(
  Object.entries(SECTION_PATHS).map(([name, path]) => [path, name])
) as Record<string, string>;
let csrfToken = '';

function hasStoredSessionMarker() {
  try { return window.localStorage.getItem(SESSION_SEEN_KEY) === 'true'; } catch { return false; }
}
function setStoredSessionMarker(active: boolean) {
  try {
    if (active) window.localStorage.setItem(SESSION_SEEN_KEY, 'true');
    else window.localStorage.removeItem(SESSION_SEEN_KEY);
  } catch { /* Browser storage can be disabled; the server cookie remains authoritative. */ }
}
type AuthState = AuthResult;

const money = (value: Listing['monto_estimado'], currency: string | null) =>
  value == null || value === ''
    ? '—'
    : new Intl.NumberFormat('es-CL', {
        style: 'currency',
        currency: currency || 'CLP',
        maximumFractionDigits: 0,
      }).format(Number(value));

const dateFmt = (value?: string | null) => {
  if (!value) return '—';
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const parsed = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  return Number.isNaN(parsed.getTime())
    ? '—'
    : new Intl.DateTimeFormat('es-CL', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(parsed);
};

const dateTimeFmt = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat('es-CL', {
        timeZone: 'America/Santiago',
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : '—';

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  const method = (options?.method ?? 'GET').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }
  const response = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  const data = await response.json();
  if (!response.ok) {
    const message = data.error || 'No fue posible completar la solicitud.';
    const reference = typeof data.requestId === 'string' && data.requestId ? ` Referencia: ${data.requestId}.` : '';
    throw new Error(`${message}${reference}`);
  }
  return data as T;
}

function StatusBadge({ state, availabilityLabel, availabilityStatus }: { state: number | null; availabilityLabel?: string | null; availabilityStatus?: string | null }) {
  const name = availabilityLabel || (state == null ? 'Sin estado' : statusNames[state] ?? `Estado ${state}`);
  const style =
    availabilityStatus === 'expired'
      ? 'bg-[#FFEBEE] text-[#B42332]'
      : state === 5
      ? 'bg-[#f0edff] text-[#5636D9]'
      : state === 8
      ? 'bg-gray-100 text-[#5D6472]'
      : state === 7
      ? 'bg-[#FFF8E1] text-[#A85B08]'
      : state === 18 || state === 19 || state === 15
      ? 'bg-[#FFEBEE] text-[#B42332]'
      : 'bg-gray-100 text-[#5D6472]';

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${style}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
      {name}
    </span>
  );
}

function ListingDetailModal({
  listing,
  companyId,
  userId,
  csrfToken,
  canEditTeam,
  loading = false,
  saved,
  saving,
  onAnalyze,
  onSave,
  analysis,
  analysisLoading,
  onGoToCompany,
  onClose,
}: {
  listing: any;
  companyId: number;
  userId: number;
  csrfToken: string;
  canEditTeam: boolean;
  loading?: boolean;
  saved: boolean | null;
  saving: boolean;
  onAnalyze: () => void;
  onSave: () => void;
  analysis: any;
  analysisLoading: boolean;
  onGoToCompany: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'ficha' | 'resumen' | 'items' | 'requisitos' | 'cronograma' | 'oferta'>('ficha');
  const [titleExpanded, setTitleExpanded] = useState(false);
  const [expandedItem, setExpandedItem] = useState<number | null>(null);
  useEffect(() => {
    if (analysis && !analysis.error) setTab('resumen');
  }, [analysis]);
  const listingTitle = String(listing.Nombre || listing.nombre || listing.CodigoExterno || 'Licitación');
  const buyer = listing.Comprador ?? {};
  const dates = listing.Fechas ?? {};
  const listedItems = Array.isArray(listing.Items?.Listado) ? listing.Items.Listado : [];
  const officialAvailability = analysis?.official?.availability ?? null;
  const closingValue = dates.FechaCierre ?? listing.FechaCierre ?? analysis?.official?.closeAt ?? null;
  const closingDate = closingValue ? new Date(closingValue) : null;
  const remainingDays = closingDate && Number.isFinite(closingDate.getTime())
    ? Math.ceil((new Date(closingDate.getFullYear(), closingDate.getMonth(), closingDate.getDate()).getTime() - new Date().setHours(0, 0, 0, 0)) / 86_400_000)
    : null;
  const buyerNeedSummary = (() => {
    const names = listedItems.map((item: any) => String(item.NombreProducto ?? item.Nombre ?? item.nombre ?? '').trim()).filter(Boolean);
    const uniqueNames = [...new Map(names.map((name: string) => [name.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), name])).values()];
    return uniqueNames.length
      ? `La ficha contempla ${uniqueNames.slice(0, 5).join('; ')}. Revisa cantidades y especificaciones en las partidas y bases oficiales.`
      : analysis?.interpretation?.executiveSummary || listing.Descripcion || 'La ficha no incluye una descripción suficiente. Abre la fuente oficial y revisa las bases.';
  })();
  const knownRequirements = [
    ['Prohibición de contratación', listing.ProhibicionContratacion],
    ['Subcontratación', listing.SubContratacion],
    ['Toma de razón', listing.TomaRazon],
    ['Renovable', listing.EsRenovable],
    ['Duración del contrato', listing.TipoDuracionContrato],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');

  const documentKeys = ['Documentos', 'Archivos', 'Anexos', 'Adjuntos'];
  const documents = documentKeys.flatMap((key) =>
    Array.isArray(listing[key]) ? listing[key].map((item: any) => ({ item, source: key })) : []
  );
  const buyerFacts = officialBuyerFacts(buyer);
  const milestones = officialMilestones(dates, listing.FechaCierre);
  const unavailableOfficialSections = missingOfficialSections(listing);
  const relevanceLevel = String(analysis?.commercialRelevance?.level ?? '');
  const relevanceLabels: Record<string, string> = {
    high: 'Alta', medium: 'Media', exploratory: 'Exploratoria', none: 'Sin coincidencia',
    excluded: 'Excluida', unavailable: 'No disponible',
  };
  const procurementCode = [listing.CodigoTipo, listing.Tipo, listing.CodigoExterno, listing.codigo_externo]
    .map((value) => String(value ?? '').match(/(?:^|-)(L1|LE|LP|LQ|LR|E2|CO|B2|H2|I2)\d{0,2}$/i)?.[1]?.toUpperCase())
    .find(Boolean) ?? null;
  const procurementRanges: Record<string, string> = {
    L1: 'Menos de 100 UTM',
    LE: 'Desde 100 y menos de 1.000 UTM',
    LP: 'Desde 1.000 y menos de 5.000 UTM',
    LQ: 'Desde 5.000 y menos de 10.000 UTM',
    LR: '10.000 UTM o más',
  };
  const procurementRange = procurementCode ? procurementRanges[procurementCode] : null;
  const amountDisplay = listing.MontoEstimado != null
    ? money(listing.MontoEstimado, listing.Moneda || null)
    : [0, '0', false].includes(listing.VisibilidadMonto)
      ? 'No publicado en la ficha oficial'
      : procurementRange
        ? 'Monto exacto no informado'
        : 'Monto no informado';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#121826]/45 p-3 backdrop-blur-sm sm:p-6 lg:p-8" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="listing-detail-title"
        className="flex h-[min(90vh,1120px)] max-h-[92dvh] min-h-0 w-[min(92vw,1440px)] max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-white/70 bg-white shadow-2xl animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E1E4EA] bg-white px-6 py-5 md:px-8 md:py-6">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider text-[#5636D9]">
              Buscar oportunidades / Ficha
            </div>
            <h2 id="listing-detail-title" className={`text-xl font-bold leading-snug text-[#171A24] md:text-2xl ${titleExpanded ? '' : 'line-clamp-2'}`}>
              {listingTitle}
            </h2>
            {listingTitle.length > 110 && (
              <button type="button" onClick={() => setTitleExpanded((expanded) => !expanded)} className="text-sm font-semibold text-[#5636D9] hover:underline">
                {titleExpanded ? 'Mostrar título resumido' : 'Ver título completo'}
              </button>
            )}
            <div className="flex flex-wrap items-center gap-2 text-sm text-[#5D6472]">
              <span className="font-mono font-semibold text-[#171A24]">{listing.CodigoExterno}</span>
              <span>•</span>
              <span className="truncate max-w-xs">{buyer.NombreOrganismo || listing.organismo || listing.NombreOrganismo || listing.OrganismoComprador || 'Organismo no informado'}</span>
              <span>•</span>
              <StatusBadge state={listing.CodigoEstado != null ? Number(listing.CodigoEstado) : null} />
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar ficha"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#5D6472] hover:bg-gray-100"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E1E4EA] bg-[#F8F9FA] px-5 md:px-8">
          {[
            { id: 'ficha', label: 'Datos oficiales' },
            { id: 'resumen', label: 'Evaluación IA' },
            { id: 'items', label: `Partidas (${listedItems.length})` },
            { id: 'requisitos', label: 'Requisitos & Docs' },
            { id: 'cronograma', label: 'Cronograma' },
            { id: 'oferta', label: 'Preparar oferta' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`whitespace-nowrap border-b-2 px-4 py-4 text-sm font-semibold transition-colors ${
                tab === t.id
                  ? 'border-[#5636D9] text-[#5636D9]'
                  : 'border-transparent text-[#5D6472] hover:text-[#171A24]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Modal Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto p-5 sm:p-7 lg:p-9">
          {loading ? (
            <div className="space-y-5" role="status" aria-live="polite">
              <div className="flex items-center justify-center gap-3 py-3 text-base font-medium text-[#5D6472]">
                <LoaderCircle size={22} className="spin text-[#5636D9]" />
                Consultando la ficha oficial de Mercado Público…
              </div>
              <div className="animate-pulse space-y-4">
                <div className="h-36 rounded-2xl bg-[#F1F2F5]" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="h-28 rounded-2xl bg-[#F1F2F5]" />
                  <div className="h-28 rounded-2xl bg-[#F1F2F5]" />
                  <div className="h-28 rounded-2xl bg-[#F1F2F5]" />
                </div>
                <div className="h-40 rounded-2xl bg-[#F1F2F5]" />
              </div>
            </div>
          ) : (
            <>
              {listing._source !== 'mercadopublico' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  Se muestran los datos guardados en Leasy. Esta vista no vuelve a consultar Mercado Público; usa las fechas de actualización local indicadas abajo.
                  {listing._detailError ? <span className="block mt-1 text-amber-800">{listing._detailError}</span> : null}
                </div>
              )}
              {(listing._sourceRetrievedAt || listing._storageUpdatedAt || listing._detailUpdatedAt) && (
                <div className="rounded-lg border border-[#E1E4EA] bg-[#F8F9FC] px-4 py-2 text-xs text-[#5D6472]">
                  Fuente: copia local · {listing._sourceRetrievedAt ? `Mercado Público consultado ${dateTimeFmt(listing._sourceRetrievedAt)}` : 'fecha de consulta a Mercado Público no disponible'} · {listing._detailUpdatedAt ? `copia del detalle actualizada ${dateTimeFmt(listing._detailUpdatedAt)}` : `detalle ${listing._detailStatus === 'pending' || listing._detailStatus === 'running' ? 'aún no cargado' : 'sin fecha de actualización disponible'}`} · {listing._storageUpdatedAt ? `listado sincronizado ${dateTimeFmt(listing._storageUpdatedAt)}` : 'sin fecha de sincronización del listado'}
                </div>
              )}
          {tab === 'items' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-xl font-bold text-[#171A24]">Partidas solicitadas</h3><p className="mt-1 text-sm text-[#667085]">Abre cada partida para revisar su detalle o cotizarla con tus precios base.</p></div><span className="rounded-full bg-[#F2F0FF] px-3 py-1.5 text-sm font-semibold text-[#5636D9]">{listedItems.length} {listedItems.length === 1 ? 'partida' : 'partidas'}</span></div>
              {listedItems.length ? (
                listedItems.map((item: any, idx: number) => (
                  <article key={idx} className={`overflow-hidden rounded-xl border bg-white transition-colors ${expandedItem===idx?'border-violet-300 shadow-sm':'border-[#E1E4EA]'}`}>
                    <button type="button" aria-expanded={expandedItem===idx} onClick={()=>setExpandedItem(expandedItem===idx?null:idx)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-[#FAF9FF]">
                      <span className="min-w-0 flex-1"><span className="block font-semibold text-[#171A24]">{item.NombreProducto || item.Nombre || 'Partida'}</span><span className="mt-1 block text-sm text-[#667085]">Código {item.CodigoProducto ?? item.Codigo ?? 'No informado'}{item.Categoria ? ` · ${item.Categoria}` : ''}</span></span>
                      <span className="rounded-full bg-[#F5F6F8] px-3 py-1.5 text-sm font-semibold text-[#475467]">{item.Cantidad ?? 'Cantidad no informada'} {item.UnidadMedida || 'unidades'}</span>
                      <span className="text-sm font-semibold text-[#5636D9]">{expandedItem===idx?'Cerrar detalle −':'Ver detalle +'}</span>
                    </button>
                    {expandedItem===idx&&<div className="border-t border-[#E1E4EA] bg-[#FCFCFE] p-4"><div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-white p-3"><span className="text-xs text-[#667085]">Cantidad solicitada</span><strong className="mt-1 block">{item.Cantidad ?? 'No informada'} {item.UnidadMedida || ''}</strong></div><div className="rounded-lg bg-white p-3"><span className="text-xs text-[#667085]">Categoría</span><strong className="mt-1 block">{item.Categoria || 'No informada'}</strong></div></div><div className="mt-3 rounded-lg bg-white p-3"><span className="text-xs font-semibold uppercase tracking-wide text-[#667085]">Descripción y especificaciones oficiales</span><p className="mt-1 whitespace-pre-line text-sm leading-6 text-[#344054]">{item.Descripcion || item.Especificacion || 'La ficha no entregó una descripción estructurada para esta partida. Revisa las bases oficiales antes de cotizar.'}</p></div><button type="button" onClick={()=>setTab('oferta')} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#5636D9] px-4 py-2 text-sm font-semibold text-white">Preparar precio para esta partida <ArrowRight size={15}/></button></div>}
                  </article>
                ))
              ) : (
                <div className="p-8 text-center text-[#8A92A6] border border-dashed border-[#E1E4EA] rounded-xl">
                  {listing._detailStatus === 'empty' ? 'No informado por Mercado Público en el detalle almacenado.' : listing._detailStatus === 'pending' || listing._detailStatus === 'running' ? 'Aún no cargado en la copia local.' : 'No disponible en la API en el detalle almacenado.'}
                </div>
              )}
            </div>
          )}

          {tab === 'ficha' && (
            <div className="space-y-5 text-sm">
              <section className="rounded-xl border border-[#E1E4EA] bg-white p-5">
                <h3 className="text-lg font-bold text-[#171A24]">Descripción oficial</h3>
                <p className="mt-2 whitespace-pre-line leading-6 text-[#344054]">{listing.Descripcion || 'No disponible en la API para esta licitación.'}</p>
              </section>
              <section className="rounded-xl border border-[#E1E4EA] bg-white p-5">
                <h3 className="text-lg font-bold text-[#171A24]">Comprador y responsable</h3>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  {buyerFacts.slice(0, 4).map(({ label, value }) => <div key={label} className="rounded-lg bg-[#F8F9FC] p-3"><dt className="text-xs text-[#667085]">{label}</dt><dd className="mt-1 font-semibold text-[#171A24]">{value ? String(value) : 'No informado por Mercado Público'}</dd></div>)}
                </dl>
              </section>
              <section className="rounded-xl border border-[#E1E4EA] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-bold text-[#171A24]">Partidas y cantidades</h3><button type="button" onClick={() => setTab('items')} className="text-sm font-semibold text-[#5636D9]">Ver detalle de partidas</button></div>
                {listedItems.length ? <ul className="mt-3 divide-y divide-[#EAECF0]">{listedItems.map((item: any, index: number) => <li key={index} className="flex flex-wrap justify-between gap-2 py-3"><span className="font-medium text-[#344054]">{item.NombreProducto || item.Nombre || 'Partida'}</span><span className="text-[#475467]">{item.Cantidad ?? 'Cantidad no informada'} {item.UnidadMedida || ''}</span></li>)}</ul> : <p className="mt-3 text-[#667085]">{listing._detailStatus === 'pending' || listing._detailStatus === 'running' ? 'Aún no cargado en la copia local.' : 'No disponible en la API para esta licitación.'}</p>}
              </section>
              <section className="rounded-xl border border-[#E1E4EA] bg-white p-5">
                <h3 className="text-lg font-bold text-[#171A24]">Fechas e hitos del proceso</h3>
                <dl className="mt-3 grid gap-2 sm:grid-cols-2">{milestones.filter((milestone) => milestone.value).map((milestone) => <div key={milestone.key} className="rounded-lg bg-[#F8F9FC] p-3"><dt className="text-xs text-[#667085]">{milestone.label}</dt><dd className="mt-1 font-semibold text-[#171A24]">{dateTimeFmt(String(milestone.value))}</dd></div>)}</dl>
              </section>
              <a href={`https://www.mercadopublico.cl/fichaLicitacion.html?idLicitacion=${encodeURIComponent(listing.CodigoExterno || '')}`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#5636D9] px-4 py-2 font-semibold text-white">Abrir ficha oficial en Mercado Público <ExternalLink size={15}/></a>
            </div>
          )}

          {tab === 'requisitos' && (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl border border-[#E1E4EA] space-y-2">
                <h4 className="font-bold text-[#171A24]">Requisitos Administrativos Estructurados</h4>
                {knownRequirements.length ? (
                  <><div className="space-y-1.5 divide-y divide-[#E1E4EA]">
                    {knownRequirements.map(([label, val]) => (
                      <div key={label} className="pt-1.5 flex justify-between">
                        <span className="text-[#5D6472]">{label}</span>
                        <b className="text-[#171A24]">{String(val)}</b>
                      </div>
                    ))}
                  </div><p className="text-[#667085]">Estos son valores estructurados de la ficha; no reemplazan los requisitos completos de las bases.</p></>
                ) : (
                  <p className="text-[#5D6472]">La API v1 no entregó requisitos administrativos completos. Revisa las bases de esta licitación en la fuente oficial antes de ofertar.</p>
                )}
              </div>

              <div className="p-4 rounded-xl border border-[#E1E4EA] space-y-2">
                <h4 className="font-bold text-[#171A24]">Documentos y Bases Adjuntas</h4>
                {documents.length ? (
                  <div className="space-y-1.5">
                    {documents.map(({ item, source }: any, idx: number) => {
                      const name = item.Nombre ?? item.NombreArchivo ?? item.Descripcion ?? `${source} ${idx + 1}`;
                      const url = item.Url ?? item.URL ?? item.Link ?? item.UrlDocumento;
                      return (
                        <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-[#F8F9FA]">
                          <span className="truncate max-w-sm font-medium">{String(name)}</span>
                          {url && (
                            <a href={String(url)} target="_blank" rel="noreferrer" className="text-[#5636D9] font-semibold hover:underline flex items-center gap-1">
                              Abrir <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-[#5D6472]">La API v1 no entrega las bases ni sus enlaces. Para esta licitación, abre la ficha oficial y descarga allí los documentos publicados. Esta acción abre solo el código actual; no inicia una carga masiva.</p>
                    <a href={`https://www.mercadopublico.cl/fichaLicitacion.html?idLicitacion=${encodeURIComponent(listing.CodigoExterno || '')}`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#5636D9] px-3 py-2 font-semibold text-white">Abrir bases y anexos en Mercado Público <ExternalLink size={14}/></a>
                  </div>
                )}
                {unavailableOfficialSections.length > 1 && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-[#7A4B00]"><strong>La API v1 no incluye estos apartados</strong><ul className="mt-1 list-disc space-y-1 pl-4">{unavailableOfficialSections.slice(1).map((item) => <li key={item}>{item}</li>)}</ul></div>}
                <div className="mt-4 border-t border-[#E1E4EA] pt-3"><h4 className="font-bold text-[#171A24]">Comprador y responsable publicados</h4><dl className="mt-2 grid gap-2 sm:grid-cols-2">{buyerFacts.map(({label,value})=><div key={label} className="rounded-lg bg-[#F8F9FC] p-3"><dt className="text-[#667085]">{label}</dt><dd className="mt-1 font-semibold text-[#171A24]">{value ? String(value) : 'No informado por la API'}</dd></div>)}</dl></div>
                <div className="mt-4 border-t border-[#E1E4EA] pt-3"><h4 className="font-bold text-[#171A24]">Condiciones estructuradas del proceso</h4><dl className="mt-2 grid gap-2 sm:grid-cols-2">{[
                  ['Tipo de licitación', listing.Tipo], ['Tipo de convocatoria (código oficial)', listing.TipoConvocatoria], ['Etapas', listing.Etapas], ['Estado de etapas', listing.EstadoEtapas],
                  ['Contrato (código oficial)', listing.Contrato], ['Duración del contrato', listing.TiempoDuracionContrato != null ? `${listing.TiempoDuracionContrato} ${listing.TipoDuracionContrato || ''}` : null],
                  ['Moneda', listing.Moneda], ['Modalidad de pago (código oficial)', listing.Modalidad], ['Tipo de pago (código oficial)', listing.TipoPago], ['Financiamiento (código oficial)', listing.FuenteFinanciamiento],
                  ['Publicidad de ofertas técnicas (código oficial)', listing.EstadoPublicidadOfertas], ['Justificación de publicidad', listing.JustificacionPublicidad], ['Subcontratación (código oficial)', listing.SubContratacion],
                  ['Toma de razón (código oficial)', listing.TomaRazon], ['Renovable (código oficial)', listing.EsRenovable],
                ].map(([label,value])=><div key={String(label)} className="rounded-lg bg-[#F8F9FC] p-3"><dt className="text-[#667085]">{label}</dt><dd className="mt-1 font-semibold text-[#171A24]">{value == null || value === '' ? 'No informado por la API' : String(value)}</dd></div>)}</dl><p className="mt-2 text-[#667085]">Los códigos se muestran tal como los entrega Mercado Público; la API no aporta aquí el texto de requisitos, criterios de evaluación ni garantías.</p></div>
              </div>
            </div>
          )}

          {tab === 'cronograma' && (
            <div className="space-y-4 text-xs">
              <h4 className="font-bold text-[#171A24]">Hitos Críticos del Proceso</h4>
              <div className="space-y-3 relative pl-4 border-l-2 border-[#5636D9]/30">
                {milestones.map((item, idx) => (
                  <div key={idx} className="relative space-y-0.5">
                    <span className={`w-2.5 h-2.5 rounded-full absolute -left-[21px] top-1 ${item.key === 'FechaCierre' ? 'bg-[#5636D9]' : 'bg-gray-300'}`} />
                    <span className="font-semibold text-[#171A24]">{item.label}</span>
                    <p className="text-[#5D6472]">{item.value ? dateTimeFmt(String(item.value)) : listing._detailStatus === 'pending' || listing._detailStatus === 'running' ? 'Aún no cargado en la copia local' : 'No informado por Mercado Público'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'resumen' && (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="flex items-center gap-2 font-bold text-[#171A24]">
                    <Sparkles size={17} className="text-[#5636D9]" /> Evaluación de oportunidad
                  </h4>
                  <p className="mt-1 text-[#667085]">Resumen oficial, encaje comercial y qué revisar ahora.</p>
                </div>
                <button
                  onClick={onAnalyze}
                  disabled={analysisLoading}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#5636D9] px-4 py-2 font-semibold text-white hover:bg-[#4b2ec7] disabled:cursor-wait disabled:opacity-70"
                >
                  {analysisLoading ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}
                  {analysisLoading ? 'Actualizando…' : analysis ? 'Actualizar evaluación' : 'Evaluar oportunidad'}
                </button>
              </div>

              {analysisLoading ? (
                <div className="space-y-3 rounded-xl border border-[#E1E4EA] bg-[#F8F9FC] p-5" role="status" aria-live="polite">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#344054]">
                    <LoaderCircle size={17} className="spin text-[#5636D9]" />
                    Consultando Mercado Público y comparando con tu catálogo…
                  </div>
                  <div className="h-2 animate-pulse rounded-full bg-[#E7E9F0]" />
                  <div className="h-2 w-3/4 animate-pulse rounded-full bg-[#E7E9F0]" />
                </div>
              ) : analysis?.error ? (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
                  <strong>No pudimos completar la evaluación</strong>
                  <p className="mt-1">{analysis.error}</p>
                </div>
              ) : analysis ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <section className="rounded-xl border border-[#DCD5FF] bg-[#F8F6FF] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#475467]">Evidencia de coincidencia</span>
                        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#5636D9]">
                          {relevanceLabels[relevanceLevel] ?? relevanceLevel ?? 'Sin nivel'}
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <strong className="text-3xl leading-none text-[#5636D9]">{analysis.commercialRelevance?.score ?? '—'}</strong>
                        <span className="text-sm text-[#667085]">puntos</span>
                      </div>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-label="Coincidencia con el catálogo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={analysis.commercialRelevance?.score ?? 0}>
                        <div className="h-full rounded-full bg-[#6941C6] transition-all" style={{ width: `${Math.max(0,Math.min(100,Number(analysis.commercialRelevance?.score)||0))}%` }} />
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[#667085]">Puntaje de evidencia según frase y fuente; no es porcentaje ni probabilidad de adjudicación.</p>
                    </section>

                    <section className="rounded-xl border border-[#E1E4EA] bg-white p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#475467]">Información de la ficha</span>
                        <span className="text-xs font-medium text-[#667085]">{analysis.coverage?.present ?? 0} de {analysis.coverage?.total ?? 0} campos</span>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <strong className="text-3xl leading-none text-[#171A24]">{analysis.coverage?.present ?? 0}</strong>
                        <span className="text-sm text-[#667085]">datos disponibles</span>
                      </div>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#EAECF0]" role="progressbar" aria-label="Campos con información en la ficha" aria-valuemin={0} aria-valuemax={analysis.coverage?.total ?? 11} aria-valuenow={analysis.coverage?.present ?? 0}>
                        <div className="h-full rounded-full bg-[#98A2B3] transition-all" style={{ width: `${Math.max(0,Math.min(100,Number(analysis.coverage?.score)||0))}%` }} />
                      </div>
                      <p className="mt-2 text-xs text-[#667085]">
                        {analysis.source === 'mercadopublico' ? 'Ficha oficial consultada al evaluar' : 'Información del índice local'}
                      </p>
                    </section>

                    <section className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                      <div className="text-sm font-semibold text-[#475467]">Plazo para investigar</div>
                      <strong className={`mt-2 block text-2xl leading-none ${analysis.decision?.tone === 'muted' ? 'text-[#667085]' : 'text-emerald-700'}`}>
                        {officialAvailability?.isOpen === false
                          ? officialAvailability.status === 'expired' ? 'Plazo vencido' : officialAvailability.label
                          : officialAvailability?.isOpen === true && remainingDays != null
                            ? `${remainingDays === 0 ? 'Hoy' : `${remainingDays} ${remainingDays === 1 ? 'día' : 'días'}`}`
                            : officialAvailability?.isOpen === true ? 'Abierta' : 'Por confirmar'}
                      </strong>
                      <p className="mt-3 text-xs leading-relaxed text-[#667085]">
                        {closingValue ? `Cierre informado: ${dateFmt(closingValue)}. ` : ''}{officialAvailability?.isOpen === false ? 'Verifica el estado actualizado antes de invertir tiempo.' : officialAvailability?.isOpen === true ? 'Confirma la hora límite y revisa las bases oficiales.' : 'Confirma el estado y el cierre en Mercado Público.'}
                      </p>
                    </section>
                  </div>

                  <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
                    <section className="space-y-4 rounded-xl border border-[#E1E4EA] bg-white p-5 lg:col-span-7">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h5 className="font-bold text-[#171A24]">Qué necesita el comprador</h5>
                          <p className="mt-1 text-xs text-[#667085]">Lectura rápida basada en la información oficial disponible</p>
                        </div>
                        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-[#8A92A6]">{analysis.source === 'mercadopublico' ? 'Fuente oficial' : 'Índice local'}</span>
                      </div>
                      <p className="leading-relaxed text-[#475467]">{buyerNeedSummary}</p>
                      {listing.Descripcion && (
                        <details className="rounded-lg border border-[#E1E4EA] bg-[#F8F9FC] px-3 py-2">
                          <summary className="cursor-pointer text-sm font-semibold text-[#5636D9]">Ver descripción oficial completa</summary>
                          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#475467]">{listing.Descripcion}</p>
                        </details>
                      )}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {[
                          ['Organismo', buyer.NombreOrganismo || listing.organismo || listing.NombreOrganismo || 'No informado'],
                          ['Unidad de compra', buyer.NombreUnidad || listing.UnidadCompra || 'No informada'],
                          ['Región', buyer.RegionUnidad || buyer.Region || 'No informada'],
                          ['Comuna', buyer.Comuna || buyer.NombreComuna || 'No informada'],
                          ['Monto estimado', amountDisplay],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded-lg bg-[#F8F9FC] p-3">
                            <span className="block text-[11px] text-[#667085]">{label}</span>
                            <strong className="mt-1 block text-sm leading-snug text-[#171A24]">{value}</strong>
                          </div>
                        ))}
                      </div>
                    </section>

                    <div className="space-y-4 lg:col-span-5">
                      {analysis.decision && (
                        <section className={`rounded-xl border p-5 ${analysis.decision.tone === 'positive' ? 'border-emerald-200 bg-emerald-50/60' : analysis.decision.tone === 'caution' ? 'border-amber-200 bg-amber-50/70' : 'border-[#E1E4EA] bg-[#F8F9FA]'}`}>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <span className="text-[10px] font-bold uppercase tracking-wide text-[#667085]">Recomendación orientativa</span>
                              <h5 className="mt-1 text-base font-bold text-[#171A24]">{analysis.decision.label}</h5>
                            </div>
                            <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#344054]">{officialAvailability?.label || 'Estado por confirmar'}</span>
                          </div>
                          <p className="mt-2 leading-relaxed text-[#344054]">{analysis.decision.summary}</p>
                          {analysis.decision.toConfirm?.length > 0 && (
                            <details className="mt-4 rounded-lg border border-amber-200 bg-white/80 px-3 py-2.5">
                              <summary className="cursor-pointer font-semibold text-[#344054]">Qué falta revisar <span className="ml-1 text-xs font-normal text-[#667085]">({analysis.decision.toConfirm.length})</span></summary>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {analysis.decision.toConfirm.slice(0, 8).map((item: string) => <span key={item} className="rounded-full border border-[#E4E7EC] bg-white px-2.5 py-1 text-xs text-[#475467]">{item}</span>)}
                              </div>
                            </details>
                          )}
                          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/5 pt-3">
                            <div className="min-w-0 flex-1">
                              <strong className="block text-sm text-[#171A24]">Siguiente paso</strong>
                              <span className="mt-0.5 block text-xs leading-relaxed text-[#5D6472]">{analysis.decision.nextAction.reason}</span>
                            </div>
                            <button type="button" onClick={() => analysis.decision.nextAction.tab === 'catalogo' ? onGoToCompany() : setTab(analysis.decision.nextAction.tab === 'analisis' ? 'resumen' : analysis.decision.nextAction.tab)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#5636D9] px-3 py-2 text-sm font-semibold text-white hover:bg-[#4b2ec7]">
                              {analysis.decision.nextAction.label}<ArrowRight size={15} />
                            </button>
                          </div>
                        </section>
                      )}
                      {analysis.coverage?.missing?.length > 0 && (
                        <details className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
                          <summary className="cursor-pointer font-semibold text-amber-950">Datos que faltan · {analysis.coverage.missing.length}</summary>
                          <ul className="mt-2 grid grid-cols-1 gap-1 text-sm text-amber-900 sm:grid-cols-2">
                            {analysis.coverage.missing.map((field: string) => <li key={field}>• {field}</li>)}
                          </ul>
                        </details>
                      )}
                    </div>
                  </div>

                  <details className="rounded-xl border border-[#E1E4EA] bg-white px-4 py-3">
                    <summary className="cursor-pointer font-semibold text-[#344054]">Alcance y criterios de esta evaluación</summary>
                    <p className="mt-2 text-sm leading-relaxed text-[#667085]">La coincidencia compara texto del catálogo con la licitación y no estima la probabilidad de adjudicación. El resumen puede usar IA generativa. Leasy no revisa las bases ni sus anexos; valida requisitos y condiciones en la fuente oficial antes de cotizar.</p>
                  </details>

                  {(analysis.interpretation?.technicalNotes?.length > 0 || analysis.interpretation?.administrativeNotes?.length > 0) && (
                    <details className="rounded-xl border border-[#E1E4EA] bg-white p-4">
                      <summary className="cursor-pointer font-semibold text-[#344054]">Notas técnicas y administrativas · lectura secundaria</summary>
                      <p className="mt-2 text-sm leading-relaxed text-[#667085]">Estas notas se basan en los campos estructurados de la ficha y no verifican el cumplimiento de requisitos. Los códigos 0/1 no sustituyen la lectura de las bases administrativas y técnicas.</p>
                      {analysis.interpretation?.technicalNotes?.length > 0 && <div className="mt-3"><strong>Aspectos técnicos</strong><ul className="mt-1 list-disc space-y-1 pl-4 text-[#5D6472]">{analysis.interpretation.technicalNotes.map((note: string, idx: number) => <li key={`t-${idx}`}>{note}</li>)}</ul></div>}
                      {analysis.interpretation?.administrativeNotes?.length > 0 && <div className="mt-3"><strong>Aspectos administrativos</strong><ul className="mt-1 list-disc space-y-1 pl-4 text-[#5D6472]">{analysis.interpretation.administrativeNotes.map((note: string, idx: number) => <li key={`a-${idx}`}>{note}</li>)}</ul></div>}
                    </details>
                  )}

                  {analysis.interpretation?.risks?.length > 0 && (
                    <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <h5 className="font-semibold text-amber-950">Riesgos a revisar</h5>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-sm leading-relaxed text-amber-900">
                        {analysis.interpretation.risks.map((risk: string, idx: number) => <li key={idx}>{risk}</li>)}
                      </ul>
                    </section>
                  )}
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-[#E1E4EA] bg-[#F8F9FC] p-5" role="status" aria-live="polite">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#344054]">
                    <LoaderCircle size={17} className="spin text-[#5636D9]" />
                    Preparando el resumen de esta oportunidad…
                  </div>
                  <div className="h-2 animate-pulse rounded-full bg-[#E7E9F0]" />
                  <div className="h-2 w-3/4 animate-pulse rounded-full bg-[#E7E9F0]" />
                </div>
              )}
            </div>
          )}

          {tab === 'oferta' && (
            <OfferPreparationPanel
              listing={listing}
              companyId={companyId}
              userId={userId}
              csrfToken={csrfToken}
              canEdit={canEditTeam}
            />
          )}
            </>
          )}
        </div>

        {/* Modal Bottom Actions Fixed (Stitch 3) */}
        <div className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-[#E1E4EA] bg-white px-5 py-4 sm:flex-row sm:items-center md:px-8">
          <button
            onClick={onSave}
            disabled={saved === true || saving}
            className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors sm:w-auto ${
              saved
                ? 'bg-[#f0edff] text-[#5636D9] border border-[#5636D9]/30'
                : 'bg-white border border-[#E1E4EA] text-[#171A24] hover:bg-gray-50'
            }`}
          >
            {/* Green star ONLY for favorites/saved as explicitly requested by prompt */}
            <Star
              size={15}
              className={saved ? 'text-[#16845B] fill-[#16845B]' : 'text-[#8A92A6]'}
            />
            {saved ? 'Guardada en Seguimiento' : saving ? 'Guardando…' : 'Guardar en Seguimiento'}
          </button>

          <a
            href={`https://www.mercadopublico.cl/fichaLicitacion.html?idLicitacion=${encodeURIComponent(listing.CodigoExterno || '')}`}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#5636D9] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#4b2ec7] sm:w-auto"
          >
            Ver en Mercado Público <ExternalLink size={14} />
          </a>
        </div>
      </div>
    </div>
  );
}

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [authState, setAuthState] = useState<'loading' | 'anonymous' | 'authenticated' | 'unavailable'>('loading');
  const [sessionNotice, setSessionNotice] = useState('');
  const [sessionCheck, setSessionCheck] = useState(0);
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [pendingLegacy, setPendingLegacy] = useState<{ id: number; name: string } | null | undefined>(undefined);
  const [claimError, setClaimError] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);

  const [section, setSection] = useState(() => PATH_SECTIONS[location.pathname] ?? 'Resumen');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  useEffect(() => {
    if (!userMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.profile-menu-wrap')) setUserMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [userMenuOpen]);
  const [health, setHealth] = useState<Health | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryMatches, setSummaryMatches] = useState<any>(null);
  const [companyPlan, setCompanyPlan] = useState<any>(null);
  const [companyPlanCompanyId, setCompanyPlanCompanyId] = useState<number | null>(null);
  const [config, setConfig] = useState<any>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Search State
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [matchLevelFilter, setMatchLevelFilter] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [modalityFilter, setModalityFilter] = useState('');
  const [closeAfterFilter, setCloseAfterFilter] = useState('');
  const [closeBeforeFilter, setCloseBeforeFilter] = useState('');
  const [searchView, setSearchView] = useState<'list' | 'board'>('list');
  const [page, setPage] = useState(1);
  const [searchResults, setSearchResults] = useState<any>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Selected Detail Modal
  const [selected, setSelected] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedSaved, setSelectedSaved] = useState<boolean | null>(null);
  const [detailSaving, setDetailSaving] = useState(false);
  const [analysis, setAnalysis] = useState<any>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);

  // Alerts State
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [alertOverview, setAlertOverview] = useState<AlertOverview | null>(null);
  const [alertCounts, setAlertCounts] = useState({ total: 0, unread: 0, pendingMatches: 0 });
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [alertsError, setAlertsError] = useState('');
  const [alertsFilter, setAlertsFilter] = useState('all');

  const isAdmin = auth?.platformRole === 'admin' || auth?.role === 'admin';
  const isPlatformAdmin = auth?.platformRole === 'admin';
  const isCompanySetup = authState === 'authenticated' && Boolean(auth?.emailVerified) && !auth?.activeCompanyId && auth?.platformRole !== 'admin';
  const detailRouteMatch = location.pathname.match(/^\/oportunidades\/([^/]+)$/);
  const detailRouteCode = detailRouteMatch ? decodeURIComponent(detailRouteMatch[1]) : '';

  const goToSection = (name: string) => {
    const path = SECTION_PATHS[name];
    if (!path) return;
    setSection(name);
    setMobileOpen(false);
    setUserMenuOpen(false);
    setAlertsOpen(false);
    if (location.pathname !== path) navigate(path, { state: null });
  };

  useEffect(() => {
    if (authState === 'loading' || authState === 'unavailable') return;
    if (authState === 'anonymous') {
      if (location.pathname !== '/login') {
        const destination = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        navigate(appLoginPath(destination), { replace: true });
      }
      return;
    }
    if (isCompanySetup) {
      if (location.pathname !== '/onboarding') navigate('/onboarding', { replace: true });
      return;
    }
    if (auth?.platformRole === 'admin' && !auth.activeCompanyId && pendingLegacy === null) {
      if (location.pathname !== '/usuarios') navigate('/usuarios', { replace: true });
      return;
    }
    if (location.pathname === '/login') {
      const requested = new URLSearchParams(location.search).get('returnTo');
      const safeDestination = appRouteFromReturnTo(requested) ?? '/';
      navigate(safeDestination, { replace: true });
      return;
    }
    if (location.pathname === '/suscripcion') {
      navigate(`/planes${location.search}`, { replace: true });
      return;
    }
    if (location.pathname === '/onboarding') {
      navigate('/', { replace: true });
      return;
    }
    if (detailRouteCode) return;
    const routeSection = PATH_SECTIONS[location.pathname];
    if (!routeSection || ((routeSection === 'Equipo y accesos' || routeSection === 'Configuración') && !isAdmin) || ((routeSection === 'Cuentas de usuario' || routeSection === 'Centro de Pruebas' || routeSection === 'Enriquecimiento de búsqueda') && !isPlatformAdmin)) {
      navigate('/', { replace: true });
      return;
    }
    if (section !== routeSection) setSection(routeSection);
  }, [authState, auth?.activeCompanyId, auth?.platformRole, detailRouteCode, isAdmin, isPlatformAdmin, isCompanySetup, location.pathname, navigate, pendingLegacy, section]);

  useEffect(() => {
    if (authState !== 'authenticated' || !auth?.activeCompanyId) { setCompanyPlan(null); setCompanyPlanCompanyId(null); return; }
    const companyId = auth.activeCompanyId;
    let active = true;
    setCompanyPlan(null);
    setCompanyPlanCompanyId(null);
    void api<any>('/api/company/plan').then((value) => { if (active) { setCompanyPlan(value); setCompanyPlanCompanyId(companyId); } }).catch(() => { if (active) { setCompanyPlan(null); setCompanyPlanCompanyId(companyId); } });
    return () => { active = false; };
  }, [authState, auth?.activeCompanyId]);

  useEffect(() => {
    if (location.pathname === '/inteligencia-mercado' && auth?.activeCompanyId && companyPlanCompanyId === auth.activeCompanyId && companyPlan && !companyPlan.plan?.marketAnalytics) {
      navigate('/planes', { replace: true });
    }
  }, [location.pathname, auth?.activeCompanyId, companyPlanCompanyId, companyPlan, navigate]);

  // Restore server-backed sessions after reloads. A temporary backend restart must not
  // be mistaken for an anonymous session or turn a valid cookie into a blank login.
  useEffect(() => {
    let mounted = true;
    const retryDelays = [0, 400, 900, 1800, 3200];
    const restoreSession = async () => {
      setAuthState('loading');
      setSessionNotice('');
      for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
        if (retryDelays[attempt]) {
          await new Promise((resolve) => window.setTimeout(resolve, retryDelays[attempt]));
        }
        if (!mounted) return;
        try {
          const session = await api<{ authenticated: boolean; csrfToken?: string; sessionExpired?: boolean } & Partial<AuthState>>(
            '/api/auth/session',
            { cache: 'no-store' }
          );
          if (!mounted) return;
          if (session.authenticated && session.csrfToken) {
            csrfToken = session.csrfToken;
            setStoredSessionMarker(true);
            setAuth(session as AuthState);
            setAuthState('authenticated');
          } else {
            setSessionNotice(session.sessionExpired || hasStoredSessionMarker() ? 'Tu sesión expiró o dejó de ser válida. Inicia sesión nuevamente.' : '');
            setAuthState('anonymous');
          }
          return;
        } catch {
          if (attempt === retryDelays.length - 1) {
            setAuthState('unavailable');
            return;
          }
        }
      }
    };
    void restoreSession();
    return () => {
      mounted = false;
    };
  }, [sessionCheck]);

  // Company permissions can change while the app is open in another tab.
  // Refresh the membership snapshot on return to the tab and periodically,
  // so editors do not have to sign out or wait for a full page reload.
  useEffect(() => {
    if (authState !== 'authenticated') return;
    let inFlight = false;
    let lastCheck = 0;
    const refreshMembership = async () => {
      if (inFlight || document.visibilityState === 'hidden' || Date.now() - lastCheck < 3000) return;
      inFlight = true;
      lastCheck = Date.now();
      try {
        const session = await api<AuthState & { authenticated: boolean }>('/api/auth/session', { cache: 'no-store' });
        if (!session.authenticated || !session.csrfToken) return;
        csrfToken = session.csrfToken;
        setAuth((current) => {
          if (!current) return current;
          const membershipChanged = current.role !== session.role || current.activeCompanyId !== session.activeCompanyId ||
            JSON.stringify(current.memberships) !== JSON.stringify(session.memberships);
          return membershipChanged ? { ...current, ...session } : current;
        });
      } catch {
        // Preserve the current session and permissions during a temporary outage.
      } finally {
        inFlight = false;
      }
    };
    window.addEventListener('focus', refreshMembership);
    document.addEventListener('visibilitychange', refreshMembership);
    const timer = window.setInterval(refreshMembership, 5_000);
    return () => {
      window.removeEventListener('focus', refreshMembership);
      document.removeEventListener('visibilitychange', refreshMembership);
      window.clearInterval(timer);
    };
  }, [authState]);

  const acceptAuth = (session: AuthState) => {
    csrfToken = session.csrfToken;
    setStoredSessionMarker(true);
    setAuth(session);
    setAuthState('authenticated');
    setError('');
    setSessionNotice('');
  };

  const signOut = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      setToast('No se pudo confirmar el cierre de sesión. Comprueba la conexión e inténtalo de nuevo.');
      return;
    }
    csrfToken = '';
    setStoredSessionMarker(false);
    setAuth(null);
    setAuthState('anonymous');
    setConfig(null);
    setSummary(null);
    goToSection('Resumen');
  };

  const claimLegacy = async () => {
    if (!pendingLegacy) return;
    setClaimBusy(true);
    setClaimError('');
    try {
      const result = await api<{ csrfToken: string }>('/api/platform/legacy-company/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId: pendingLegacy.id }),
      });
      csrfToken = result.csrfToken;
      const session = await api<AuthState & { authenticated: boolean }>('/api/auth/session');
      acceptAuth(session);
    } catch (e) {
      setClaimError(e instanceof Error ? e.message : 'No se pudo vincular la empresa local.');
    } finally {
      setClaimBusy(false);
    }
  };

  useEffect(() => {
    if (authState !== 'authenticated' || auth?.platformRole !== 'admin' || auth.activeCompanyId) return;
    void api<{ available: boolean; company: { id: number; name: string } | null }>(
      '/api/platform/legacy-company/pending'
    )
      .then((res) => setPendingLegacy(res.available ? res.company : null))
      .catch((e) => setClaimError(e instanceof Error ? e.message : 'No se pudo revisar empresa pendiente.'));
  }, [authState, auth?.platformRole, auth?.activeCompanyId]);

  const refresh = useCallback(async () => {
    if (authState !== 'authenticated') return;
    try {
      const [h, s] = await Promise.all([api<Health>('/api/health'), api<Summary>('/api/resumen')]);
      setHealth(h);
      setSummary(s);
      if (section === 'Configuración' && auth?.activeCompanyId && isAdmin) {
        setConfig(await api<any>('/api/configuracion'));
      }
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo conectar con el servidor.');
    }
  }, [authState, auth?.activeCompanyId, isAdmin, section]);

  useEffect(() => {
    if (authState === 'authenticated') void refresh();
  }, [authState, refresh]);

  // Load Alerts
  const loadAlerts = useCallback(async (f = 'all') => {
    setAlertsLoading(true);
    setAlertsError('');
    try {
      await api('/api/alerts/evaluate', { method: 'POST' });
      const [res, overview] = await Promise.all([
        api<{ items: AlertItem[]; counts: { total: number; unread: number; pendingMatches: number } }>(`/api/alerts?filter=${f}`),
        api<AlertOverview>('/api/alerts/overview'),
      ]);
      setAlerts(res.items);
      setAlertCounts(res.counts);
      setAlertOverview(overview);
    } catch (e) {
      setAlertsError(e instanceof Error ? e.message : 'No se pudieron cargar las alertas.');
    } finally {
      setAlertsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'Alertas' && authState === 'authenticated' && auth?.activeCompanyId) {
      void loadAlerts(alertsFilter);
    }
  }, [section, authState, auth?.activeCompanyId, alertsFilter, loadAlerts]);

  const refreshAlertCounts = useCallback(async () => {
    if (authState !== 'authenticated' || !auth?.activeCompanyId) return;
    try {
      const counts = await api<{ total: number; unread: number; pendingMatches: number }>('/api/alerts/count');
      setAlertCounts(counts);
    } catch {
      /* ignore */
    }
  }, [authState, auth?.activeCompanyId]);

  useEffect(() => {
    if (authState !== 'authenticated' || !auth?.activeCompanyId) return;
    void refreshAlertCounts();
    const timer = window.setInterval(() => {
      void api('/api/alerts/evaluate', { method: 'POST' }).then(refreshAlertCounts).catch(() => {});
    }, ALERT_CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [authState, auth?.activeCompanyId, refreshAlertCounts]);

  const openDetail = async (code: string, updateRoute = true) => {
    const targetPath = `/oportunidades/${encodeURIComponent(code)}`;
    const returnTo = detailRouteCode
      ? (location.state as { returnTo?: string } | null)?.returnTo ?? '/buscar'
      : location.pathname;
    if (updateRoute && location.pathname !== targetPath) {
      navigate(targetPath, { state: { returnTo } });
    }
    setSelected({ loading: true, _requestedCode: code });
    setSelectedSaved(null);
    setDetailSaving(false);
    setDetailLoading(true);
    setAnalysis(null);
    try {
      const [data, tracking] = await Promise.all([
        api<{ listing: any; detailAvailable: boolean; storageUpdatedAt?: string | null; detailRetrievedAt?: string | null; detailUpdatedAt?: string | null; detailStatus?: string | null }>(`/api/licitaciones/${encodeURIComponent(code)}/local`)
          .then((localResult) => ({ ...localResult, source: 'local', detailError: null }))
          .catch((error: unknown) => { throw error instanceof Error ? error : new Error('No se pudo cargar la copia local.'); }),
        api<{ saved: boolean }>(`/api/company/tracking/lookup?codigo=${encodeURIComponent(code)}`).catch(() => ({
          saved: false,
        })),
      ]);
      setSelected({ ...data.listing, _source: data.source, _sourceRetrievedAt: data.detailRetrievedAt, _storageUpdatedAt: data.storageUpdatedAt, _detailUpdatedAt: data.detailUpdatedAt, _detailStatus: data.detailStatus, _detailError: data.detailError });
      setSelectedSaved(tracking.saved);
      void api(`/api/company/opportunities/${encodeURIComponent(code)}/read`, { method: 'POST' })
        .then(() => window.dispatchEvent(new Event('oportuna:refresh-opportunities')))
        .catch(() => {});
    } catch (e) {
      setSelected({ error: e instanceof Error ? e.message : 'No se encontró el detalle local.' });
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (authState !== 'authenticated' || !auth?.activeCompanyId || !detailRouteCode) return;
    if (
      selected?._requestedCode === detailRouteCode ||
      selected?.CodigoExterno === detailRouteCode ||
      selected?.codigo_externo === detailRouteCode
    ) return;
    void openDetail(detailRouteCode, false);
  }, [authState, auth?.activeCompanyId, detailRouteCode]);

  useEffect(() => {
    if (!detailRouteCode && selected) {
      setSelected(null);
      setSelectedSaved(null);
      setAnalysis(null);
    }
  }, [detailRouteCode]);

  const closeDetail = () => {
    setSelected(null);
    setSelectedSaved(null);
    setAnalysis(null);
    if (detailRouteCode) {
      const returnTo = (location.state as { returnTo?: string } | null)?.returnTo;
      navigate(returnTo && PATH_SECTIONS[returnTo] ? returnTo : '/buscar');
    }
  };

  const analyzeListing = async (code: string) => {
    setAnalysisLoading(true);
    try {
      const res = await api<any>(`/api/buscador/analysis/${encodeURIComponent(code)}`, { method: 'POST' });
      setAnalysis(res);
    } catch (e) {
      setAnalysis({ error: e instanceof Error ? e.message : 'No se pudo analizar esta licitación.' });
    } finally {
      setAnalysisLoading(false);
    }
  };

  const saveOpportunity = async (code: string) => {
    try {
      const res = await api<{ estado: string; created: boolean }>(`/api/company/tracking`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: code }),
      });
      setToast(
        res.created ? `Licitación ${code} guardada en Seguimiento.` : `Licitación ${code} ya estaba en Seguimiento.`
      );
      void refreshAlertCounts();
      setSelectedSaved(true);
      return true;
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'No se pudo guardar.');
      return false;
    }
  };

  const runSearch = async (q = search, p = 1) => {
    if (q.trim().length < 2) {
      setToast('Escribe al menos 2 caracteres para buscar oportunidades.');
      return;
    }
    setSearchLoading(true);
    setSearchError(null);
    setSearchResults(null);
    try {
      const res = await api<any>('/api/buscador/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          page: p,
          pageSize: 10,
          states: stateFilter ? [Number(stateFilter)] : [],
          matchLevel: matchLevelFilter || undefined,
          region: regionFilter || null,
          modality: modalityFilter || null,
          closeAfter: closeAfterFilter || null,
          closeBefore: closeBeforeFilter || null,
        }),
      });
      setSearch(q);
      setPage(p);
      setSearchResults(res);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No pudimos completar la búsqueda.';
      setSearchError(message);
      setToast(message);
    } finally {
      setSearchLoading(false);
    }
  };

  const beginSummarySearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = search.trim();
    if (query.length < 2) {
      setToast('Escribe al menos 2 caracteres para buscar oportunidades.');
      return;
    }
    setSearch(query);
    setSearchResults(null);
    goToSection('Buscar oportunidades');
  };

  useEffect(() => {
    if (authState === 'authenticated' && section === 'Buscar oportunidades' && !searchResults && search.trim().length >= 2) {
      void runSearch(search, 1);
    }
  }, [authState, section, searchResults]);

  const changeCompany = async (companyId: number) => {
    try {
      const next = await api<AuthState>('/api/auth/company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId }),
      });
      csrfToken = next.csrfToken;
      setAuth(next);
      setAlerts([]);
      setAlertCounts({ total: 0, unread: 0, pendingMatches: 0 });
      setAlertsOpen(false);
      goToSection('Resumen');
      void refreshAlertCounts();
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'No se pudo cambiar de empresa.');
    }
  };

  const acceptInvitationPrompt = async () => {
    const token = window.prompt('Pega el token de invitación recibido por el Administrador:');
    if (!token?.trim()) return;
    try {
      const next = await api<AuthState>('/api/auth/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invitationToken: token.trim() }),
      });
      csrfToken = next.csrfToken;
      setAuth(next);
      goToSection('Resumen');
      setToast('Invitación aceptada. Ya puedes acceder a la nueva empresa.');
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'No se pudo aceptar la invitación.');
    }
  };

  const todayLabel = useMemo(
    () => new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()),
    []
  );
  const greetingName = auth?.firstName?.trim()
    || auth?.email.split('@')[0].split(/[._-]/)[0].replace(/^./, (letter) => letter.toLocaleUpperCase('es-CL'))
    || 'Hola';

  if (authState === 'loading') {
    return (
      <main className="min-h-screen bg-[#F5F6F8] flex items-center justify-center p-4">
        <div className="bg-white p-6 rounded-2xl border border-[#E1E4EA] shadow-sm flex items-center gap-3 text-sm text-[#171A24]">
          <LoaderCircle className="spin text-[#5636D9]" size={20} />
          Verificando tu sesión en Leasy…
        </div>
      </main>
    );
  }

  if (authState === 'unavailable') {
    return (
      <main className="min-h-screen bg-[#F5F6F8] flex items-center justify-center p-4">
        <section className="w-full max-w-md bg-white p-6 rounded-2xl border border-[#E1E4EA] shadow-sm text-center space-y-4" aria-live="polite">
          <h1 className="text-lg font-bold text-[#171A24]">No pudimos comprobar tu sesión</h1>
          <p className="text-sm text-[#5D6472]">El servidor de Leasy no respondió. Tu sesión no se ha cerrado. Comprueba que la aplicación esté iniciada y vuelve a intentarlo.</p>
          <button type="button" onClick={() => setSessionCheck((value) => value + 1)} className="w-full h-11 bg-[#5636D9] hover:bg-[#4b2ec7] text-white font-semibold rounded-xl text-sm">Volver a comprobar</button>
        </section>
      </main>
    );
  }

  if (authState === 'anonymous') {
    return <AuthGate onAuthenticated={acceptAuth} initialError={sessionNotice} />;
  }

  if (auth && !auth.emailVerified) {
    return <EmailVerificationGate session={auth} onAuthenticated={acceptAuth} />;
  }

  if (auth?.platformRole === 'admin' && !auth.activeCompanyId && pendingLegacy !== null) {
    return pendingLegacy === undefined ? (
      <main className="min-h-screen bg-[#F5F6F8] flex items-center justify-center p-4">
        <div className="bg-white p-6 rounded-2xl border border-[#E1E4EA] shadow-sm flex items-center gap-3 text-sm text-[#171A24]">
          <LoaderCircle className="spin text-[#5636D9]" size={20} />
          Revisando espacio local…
        </div>
      </main>
    ) : (
      <LegacyClaim company={pendingLegacy} onClaim={() => void claimLegacy()} busy={claimBusy} error={claimError} />
    );
  }

  if (!auth?.activeCompanyId && auth?.platformRole !== 'admin') {
    return <NoCompanyOnboarding session={auth!} onAuthenticated={acceptAuth} />;
  }

  const navGroups = [
    {
      label: 'Explorar',
      items: [
        { name: 'Resumen', icon: LayoutDashboard },
        { name: 'Resumen V2 · vista previa', icon: BarChart3 },
        { name: 'Buscar oportunidades', icon: Search },
        { name: 'Oportunidades', icon: Sparkles },
        { name: 'Agentes IA', icon: FileSearch },
        { name: 'Inteligencia de mercado', icon: BarChart3 },
        { name: 'Analítica', icon: BarChart3, subItem: true },
      ],
    },
    {
      label: 'Gestionar',
      items: [
        { name: 'Seguimiento', icon: Activity },
        { name: 'Calendario', icon: CalendarDays },
        { name: 'Alertas', icon: Bell },
      ],
    },
    {
      label: 'Espacio de trabajo',
      items: [
        { name: 'Mi empresa', icon: Building2 },
        { name: 'Precios base', icon: Calculator },
        ...(isAdmin ? [{ name: 'Equipo y accesos', icon: Users }] : []),
        ...(isPlatformAdmin ? [{ name: 'Cuentas de usuario', icon: Users }] : []),
        ...(isAdmin ? [{ name: 'Configuración', icon: Settings }] : []),
      ],
    },
    ...(isPlatformAdmin ? [{ label: 'Herramientas internas', items: [{ name: 'Centro de Pruebas', icon: FlaskConical, isSandbox: true }, { name: 'Enriquecimiento de búsqueda', icon: Database }] }] : []),
  ];

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#171A24] antialiased flex flex-col lg:flex-row">
      {/* SIDEBAR NAVIGATION (Desktop fixed / Mobile drawer conforming to Stitch) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-[#E1E4EA] p-5 flex flex-col justify-between gap-4 overflow-y-auto transition-transform duration-200 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div className="space-y-6">
          {/* Brand header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <BrandLogo alt="Leasy.cl" className="block max-w-full object-contain" />
            </div>
            <button
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-1 text-[#5D6472] hover:bg-gray-100 rounded-lg"
            >
              <X size={18} />
            </button>
          </div>

          {/* Active Company Selector Pill */}
          <div className="p-2.5 rounded-xl bg-[#F8F9FA] border border-[#E1E4EA] flex flex-col items-stretch">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 size={16} className="text-[#5636D9] shrink-0" />
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold text-[#8A92A6] block">Empresa activa</span>
                <span className="font-semibold text-xs text-[#171A24] truncate block">
                  {auth.memberships.find((m) => m.companyId === auth.activeCompanyId)?.companyName || 'Mi Empresa'}
                </span>
              </div>
            </div>
            {auth.memberships.length > 1 && (
              <select
                aria-label="Empresa activa"
                value={auth.activeCompanyId ?? ''}
                onChange={(e) => void changeCompany(Number(e.target.value))}
                className="lg:hidden mt-2 h-8 w-full min-w-0 px-2 rounded-lg border border-[#E1E4EA] text-xs text-[#171A24] bg-white"
              >
                {auth.memberships.map((membership) => (
                  <option key={membership.companyId} value={membership.companyId}>{membership.companyName}</option>
                ))}
              </select>
            )}
          </div>

          {/* Primary navigation, grouped by the work each section supports */}
          <nav aria-label="Navegación principal" className="space-y-4">
            {navGroups.map((group) => (
              <div key={group.label} className="space-y-1">
                <span className="text-[10px] uppercase font-bold text-[#8A92A6] px-3 tracking-wider block mb-1">
                  {group.label}
                </span>
                {group.items.map((item) => {
                  const active = section === item.name;
                  return (
                    <button
                      key={item.name}
                      onClick={() => goToSection(item.name)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full h-10 px-3 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors ${'subItem' in item && item.subItem ? 'pl-8 h-9 text-[11px]' : ''} ${
                        active
                          ? 'bg-[#f0edff] text-[#5636D9]'
                          : 'text-[#5D6472] hover:bg-[#F8F9FA] hover:text-[#171A24]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <item.icon size={17} className={active ? 'text-[#5636D9]' : 'text-[#8A92A6]'} />
                        <span>{item.name}</span>
                      </div>
                      {'isSandbox' in item && item.isSandbox && (
                        <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                          Aislado
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Sidebar Bottom Profile */}
        <div className="pt-4 border-t border-[#E1E4EA] space-y-3">
          <div className="grid grid-cols-2 gap-2 lg:hidden">
            <button type="button" onClick={() => goToSection('Mi perfil')} className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#E1E4EA] bg-white text-xs font-semibold text-[#5D6472] hover:bg-[#F8F9FA]">
              <UserRound size={14} /> Mi perfil
            </button>
            <button type="button" onClick={() => goToSection('Plan y suscripción')} className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#E1E4EA] bg-white text-xs font-semibold text-[#5D6472] hover:bg-[#F8F9FA]">
              <CreditCard size={14} /> Plan y suscripción
            </button>
            <button type="button" onClick={() => goToSection('Seguridad')} className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#E1E4EA] bg-white text-xs font-semibold text-[#5D6472] hover:bg-[#F8F9FA]">
              <Shield size={14} /> Seguridad
            </button>
          </div>
          <div className="flex items-center justify-between p-2 rounded-xl bg-[#F8F9FA] border border-[#E1E4EA]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#f0edff] text-[#5636D9] font-bold text-xs flex items-center justify-center shrink-0">
                {auth.firstName ? auth.firstName[0].toUpperCase() : auth.email[0].toUpperCase()}
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-xs text-[#171A24] truncate block">
                  {auth.firstName ? `${auth.firstName} ${auth.lastName}` : auth.email}
                </span>
                <span className="text-[10px] text-[#8A92A6] block truncate">
                  {auth.platformRole === 'admin' ? 'Administrador de plataforma' : 'Cliente'}
                </span>
              </div>
            </div>
            <button
              onClick={() => void signOut()}
              title="Cerrar sesión"
              className="p-1.5 text-[#8A92A6] hover:text-red-600 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/20 lg:hidden backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* MAIN CONTENT AREA */}
      <div className="min-w-0 flex-1 lg:ml-64 flex flex-col min-h-screen">
        {/* TOPBAR */}
        <header className={`summary-topbar h-14 bg-white border-b border-[#E1E4EA] px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30 shadow-sm ${section === 'Resumen' ? 'summary-topbar-home' : ''}`}>
          <div className="summary-topbar-identity flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 text-[#5D6472] hover:bg-gray-100 rounded-lg"
              aria-label="Abrir navegación"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#5D6472]">
              <span className="font-semibold text-[#5636D9]">{section}</span>
            </div>
          </div>

          <form className="summary-topbar-search" onSubmit={beginSummarySearch} role="search">
            <Search size={17} aria-hidden="true" />
            <input
              id="global-opportunity-search"
              name="globalSearch"
              aria-label="Búsqueda global de oportunidades"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar licitaciones, compras ágiles o palabras clave…"
            />
          </form>

          <div className="summary-topbar-actions flex items-center gap-3 text-xs">
            <button type="button" onClick={() => goToSection('Mercado Público')} className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E1E4EA] bg-white px-3 font-semibold text-[#5D6472] hover:border-[#5636D9] hover:text-[#5636D9]"><Puzzle size={14}/> Mercado Público</button>
            <button type="button" onClick={() => goToSection('Plan y suscripción')} className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#5636D9] px-3 font-semibold text-white hover:bg-[#4b2ec7]"><CreditCard size={14}/> Ver planes</button>
            <button
              type="button"
              onClick={() => goToSection('Buscar oportunidades')}
              aria-label="Buscar oportunidades"
              className="summary-mobile-search lg:hidden h-8 w-8 rounded-lg border border-[#E1E4EA] text-[#5D6472] hover:bg-[#F8F9FA] flex items-center justify-center"
            >
              <Search size={16} />
            </button>
            <span className="summary-topbar-date hidden 2xl:flex items-center gap-1.5 text-[#5D6472] bg-[#F8F9FA] px-3 py-1 rounded-full border border-[#E1E4EA]">
              <Clock3 size={13} className="text-[#8A92A6]" />
              {todayLabel}
            </span>

            {auth.memberships.length > 1 && (
              <select
                aria-label="Empresa activa"
                value={auth.activeCompanyId ?? ''}
                onChange={(e) => void changeCompany(Number(e.target.value))}
                className="hidden sm:block h-8 w-16 min-w-0 px-1 rounded-lg border border-[#E1E4EA] text-xs text-[#171A24] bg-white sm:w-auto sm:max-w-[160px]"
              >
                {auth.memberships.map((m) => (
                  <option key={m.companyId} value={m.companyId}>
                    {m.companyName}
                  </option>
                ))}
              </select>
            )}

            <button
              onClick={() => void acceptInvitationPrompt()}
              type="button"
              aria-label="Aceptar invitación"
              title="Aceptar invitación"
              className="hidden md:flex w-8 items-center justify-center gap-1.5 h-8 px-0 rounded-lg border border-[#E1E4EA] text-[#5D6472] hover:bg-[#F8F9FA] transition-colors 2xl:w-auto 2xl:px-3"
            >
              <MailPlus size={14} />
              <span className="hidden 2xl:inline">Aceptar invitación</span>
            </button>

            {/* Notification Bell */}
            <AlertNotificationPanel
              items={alerts}
              unread={alertCounts.unread}
              pendingMatches={alertCounts.pendingMatches}
              open={alertsOpen}
              loading={alertsLoading}
              error={alertsError}
              onToggle={() => {
                const next = !alertsOpen;
                setAlertsOpen(next);
                if (next) void loadAlerts('all');
              }}
              onNavigate={() => {
                setAlertsOpen(false);
                setAlertsFilter('all');
                goToSection('Alertas');
              }}
              onPending={() => {
                setAlertsOpen(false);
                setAlertsFilter('pending');
                goToSection('Alertas');
              }}
              onRead={(id) => {
                void api(`/api/alerts/${id}/read`, { method: 'POST' }).then(() => {
                  setAlerts((curr) => alertsFilter === 'unread' || alertsFilter === 'pending'
                    ? curr.filter((item) => item.id !== id)
                    : curr.map((item) => (item.id === id ? { ...item, readAt: new Date().toISOString() } : item)));
                  void refreshAlertCounts();
                });
              }}
              onDismiss={(id) => {
                void api(`/api/alerts/${id}/dismiss`, { method: 'POST' }).then(() => {
                  setAlerts((curr) => curr.filter((it) => it.id !== id));
                  void refreshAlertCounts();
                });
              }}
              onOpen={(item) => {
                setAlertsOpen(false);
                void openDetail(item.code);
              }}
            />
            <div className="profile-menu-wrap relative hidden lg:block">
              <button
                type="button"
                className="summary-topbar-profile flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-[#F8F9FA]"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-controls="account-profile-menu"
                onClick={() => setUserMenuOpen((open) => !open)}
              >
                <span className="summary-topbar-avatar">
                  {auth.firstName ? auth.firstName[0].toUpperCase() : auth.email[0].toUpperCase()}
                </span>
                <span className="min-w-0">
                  <b>{greetingName}</b>
                  <small>{auth.platformRole === 'admin' ? 'Administrador de plataforma' : 'Cliente'}</small>
                </span>
              </button>
              {userMenuOpen && (
                <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-[#E1E4EA] bg-white p-2 shadow-lg">
                  <div className="px-3 pt-1 text-[10px] font-bold uppercase tracking-wider text-[#8A92A6]">Cuenta</div>
                  <div className="px-3 py-2">
                    <b className="block truncate text-xs text-[#171A24]">{greetingName}</b>
                    <span className="block truncate text-xs text-[#8A92A6]">{auth.email}</span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => goToSection('Plan y suscripción')}
                    className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[#5D6472] hover:bg-[#F8F9FA]"
                  >
                    <CreditCard size={15} /> Plan y suscripción
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => goToSection('Mi perfil')}
                    className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[#5D6472] hover:bg-[#F8F9FA]"
                  >
                    <UserRound size={15} /> Mi perfil
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setUserMenuOpen(false); goToSection('Seguridad'); }}
                    className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[#5D6472] hover:bg-[#F8F9FA]"
                  >
                    <Shield size={15} /> Seguridad
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setUserMenuOpen(false); void signOut(); }}
                    className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[#5D6472] hover:bg-[#F8F9FA]"
                  >
                    <LogOut size={15} /> Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* BODY CONTAINER */}
        <main className="min-w-0 flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* SECTION: RESUMEN (Stitch screen 1) */}
          {section === 'Mi perfil' && (
            <ProfilePage
              session={auth}
              onProfileUpdated={(fields) => setAuth((current) => current ? { ...current, ...fields } : current)}
              onNavigateSecurity={() => goToSection('Seguridad')}
            />
          )}
          {section === 'Seguridad' && <SecurityPage session={auth} />}
          {section === 'Plan y suscripción' && <SubscriptionPage csrfToken={auth.csrfToken} canRequest={auth.role === 'admin'} onPlanLoaded={setCompanyPlan} />}
          {section === 'Mercado Público' && <MarketPublicoBridge code={new URLSearchParams(location.search).get('codigo') ?? ''} csrfToken={auth.csrfToken} companyName={auth.memberships.find(membership => membership.companyId === auth.activeCompanyId)?.companyName || 'Empresa activa'} canSave={auth.role === 'admin' || auth.role === 'collaborator'} onSaved={() => goToSection('Seguimiento')} />}
          {section === 'Oportunidades' && <OpportunityInbox csrfToken={auth.csrfToken} canManage={auth.role === 'admin' || auth.role === 'collaborator'} onOpen={(code) => void openDetail(code)} onSave={saveOpportunity} />}

          {section === 'Resumen' && (
            <div className="summary-page space-y-6">
              <section className="summary-welcome flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="min-w-0">
                  <div className="summary-context flex flex-wrap items-center gap-2 mb-2">
                    <span className="summary-company-chip">
                      <Building2 size={14} />
                      {auth.memberships.find((membership) => membership.companyId === auth.activeCompanyId)?.companyName || 'Empresa activa'}
                    </span>
                    <span className="summary-date-chip"><Clock3 size={13} /> {todayLabel}</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-[#171A24] tracking-tight flex items-center gap-2">
                    Buenos días, {greetingName}
                    <span role="img" aria-label="saludo" className="text-2xl select-none">👋</span>
                  </h1>
                  <p className="text-sm text-[#5D6472] mt-1">
                    Aquí tienes el estado de las licitaciones indexadas y las coincidencias para tu empresa.
                  </p>
                </div>
                {isAdmin && (
                  <button
                    onClick={() => goToSection('Configuración')}
                    className="summary-config-link shrink-0"
                  >
                    <Settings size={15} /> Gestionar integraciones
                  </button>
                )}
              </section>

              <RevenueDesk
                onOpen={(code) => void openDetail(code)}
                onViewAll={() => goToSection('Seguimiento')}
                onSearch={() => goToSection('Oportunidades')}
              />

              <section className="summary-metric-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Métricas del índice">
                <article className="summary-metric-card">
                  <div className="summary-metric-top"><span className="summary-metric-icon"><Database size={18} /></span><span className="summary-metric-tag">Índice local</span></div>
                  <strong>{summary ? summary.total.toLocaleString('es-CL') : '—'}</strong>
                  <span>Licitaciones registradas</span>
                </article>
                <article className="summary-metric-card">
                  <div className="summary-metric-top"><span className="summary-metric-icon"><Activity size={18} /></span><span className="summary-metric-tag">Publicada</span></div>
                  <strong>{summary?.estados?.find((state) => state.codigoEstado === 5)?.total.toLocaleString('es-CL') ?? '—'}</strong>
                  <span>En el índice local</span>
                </article>
                <article className="summary-metric-card">
                  <div className="summary-metric-top"><span className="summary-metric-icon"><Sparkles size={18} /></span><span className="summary-metric-tag">Última ejecución</span></div>
                  <strong>{summary?.ultimaSincronizacion?.totalInsertados?.toLocaleString('es-CL') ?? '—'}</strong>
                  <span>Registros incorporados</span>
                </article>
                <article className="summary-metric-card">
                  <div className="summary-metric-top"><span className="summary-metric-icon"><Clock3 size={18} /></span><span className="summary-metric-tag">ChileCompra</span></div>
                  <strong className="summary-metric-date">{summary?.ultimaSincronizacion?.fechaConsultada ? dateFmt(summary.ultimaSincronizacion.fechaConsultada) : '—'}</strong>
                  <span>Último período consultado</span>
                </article>
              </section>

              <section className="summary-search-feature">
                <div className="summary-search-copy">
                  <span className="summary-search-eyebrow"><Sparkles size={14} /> Búsqueda en Mercado Público</span>
                  <h2>Encuentra oportunidades para tu negocio</h2>
                  <p>Busca licitaciones y compras ágiles con los filtros y criterios disponibles en Leasy.</p>
                </div>
                <form className="summary-feature-search" onSubmit={beginSummarySearch} role="search">
                  <Search size={18} aria-hidden="true" />
                  <input
                    aria-label="Buscar licitaciones"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Describe qué ofrece tu empresa…"
                  />
                  <button type="submit"><Search size={15} /> Buscar licitaciones</button>
                </form>
              </section>

              <section className="summary-insight-grid grid grid-cols-1 xl:grid-cols-12 gap-5">
                <article className="summary-activity-panel xl:col-span-8">
                  <div className="summary-section-heading">
                    <div>
                      <h2>Actividad reciente</h2>
                      <p>Sincronizaciones y registros más recientes del índice local</p>
                    </div>
                    <button onClick={() => goToSection('Buscar oportunidades')} className="summary-text-link">Ver licitaciones <ArrowRight size={14} /></button>
                  </div>
                  {summary?.ultimaSincronizacion ? (
                    <div className="summary-sync-card">
                      <div className="summary-sync-icon"><Database size={17} /></div>
                      <div className="min-w-0 flex-1">
                        <div className="summary-sync-title-row">
                          <strong>Última sincronización</strong>
                          <span className={`summary-run-status ${summary.ultimaSincronizacion.estado === 'completada' ? 'is-complete' : 'is-pending'}`}>
                            {summary.ultimaSincronizacion.estado || 'Sin estado'}
                          </span>
                        </div>
                        <span>{summary.ultimaSincronizacion.startedAt ? dateTimeFmt(summary.ultimaSincronizacion.startedAt) : 'Fecha no disponible'}</span>
                        <div className="summary-sync-stats">
                          <span><b>{summary.ultimaSincronizacion.totalRecibidos ?? '—'}</b> recibidos</span>
                          <span><b>{summary.ultimaSincronizacion.totalInsertados ?? '—'}</b> incorporados</span>
                          <span><b>{summary.ultimaSincronizacion.totalActualizados ?? '—'}</b> actualizados</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="summary-empty-state">Aún no hay sincronizaciones registradas para mostrar.</div>
                  )}
                  <div className="summary-recent-list">
                    {(summary?.ultimasLicitaciones ?? []).slice(0, 3).map((item) => (
                      <button key={item.codigo_externo} onClick={() => void openDetail(item.codigo_externo)} className="summary-recent-item">
                        <span className="summary-recent-marker"><FileSearch size={15} /></span>
                        <span className="summary-recent-copy">
                          <b>{item.nombre || 'Nombre no disponible'}</b>
                          <small>{item.codigo_externo} · {item.organismo || 'Organismo no informado'}</small>
                        </span>
                        <ArrowRight size={14} className="summary-recent-arrow" />
                      </button>
                    ))}
                    {!summary?.ultimasLicitaciones?.length && <div className="summary-empty-state">No hay licitaciones recientes en el índice.</div>}
                  </div>
                </article>

                <article className="summary-evolution-panel xl:col-span-4">
                  <div className="summary-section-heading">
                    <div>
                      <h2>Panorama por modalidad de compra</h2>
                      <p>Coincidencias del perfil en el índice local</p>
                    </div>
                    <button onClick={() => goToSection('Oportunidades')} className="summary-text-link">Ver todas <ArrowRight size={14} /></button>
                  </div>
                  {(() => {
                    const buckets = new Map<string, { total: number; score: number }>([
                      ['Licitación Pública', { total: 0, score: 0 }],
                      ['Compra Ágil', { total: 0, score: 0 }],
                      ['Convenio Marco', { total: 0, score: 0 }],
                      ['Otras modalidades', { total: 0, score: 0 }],
                    ]);
                    for (const item of summaryMatches?.items ?? []) {
                      const code = String(item.codigo_externo ?? '').toUpperCase();
                      const modality = /(?:^|-)COT\d*$/.test(code) ? 'Compra Ágil'
                        : /(?:^|-)CM\d*$/.test(code) ? 'Convenio Marco'
                          : /(?:^|-)L(?:1|E|P|Q|R|S)\d*$/.test(code) ? 'Licitación Pública' : 'Otras modalidades';
                      const bucket = buckets.get(modality)!;
                      bucket.total += 1;
                      bucket.score += Number(item.score || 0);
                    }
                    const rows = [...buckets.entries()];
                    const max = Math.max(1, ...rows.map(([, value]) => value.total));
                    return summaryMatches?.items ? <div className="summary-modality-chart" aria-label="Coincidencias recomendadas por modalidad de compra">
                      {rows.map(([label, value]) => <div className="summary-modality-row" key={label}>
                        <div className="summary-modality-caption"><span>{label}</span><b>{value.total.toLocaleString('es-CL')} {value.total === 1 ? 'oportunidad' : 'oportunidades'}{value.total > 0 && <small> · Match prom. {Math.round(value.score / value.total)} pts</small>}</b></div>
                        <div className="summary-modality-track" role="img" aria-label={`${label}: ${value.total} oportunidades`}><span style={{ width: `${value.total ? Math.max(4, value.total / max * 100) : 0}%` }} /></div>
                      </div>)}
                    </div> : <div className="summary-empty-state">Cargando coincidencias de tu empresa…</div>;
                  })()}
                  <p className="summary-chart-note">Conteo dentro de las coincidencias evaluadas para tu empresa. La modalidad se identifica por el código de Mercado Público; el puntaje es evidencia textual, no una probabilidad de adjudicación.</p>
                </article>
              </section>

              <CompanyOpportunities
                csrfToken={auth.csrfToken}
                onConfigure={() => goToSection('Mi empresa')}
                onOpenListing={(code) => void openDetail(code)}
                onViewAll={() => goToSection('Oportunidades')}
                onDataLoaded={setSummaryMatches}
                summaryCards
              />
            </div>
          )}

          {section === 'Resumen V2 · vista previa' && (
            <SummaryV2
              summary={summary}
              companyName={auth.memberships.find((membership) => membership.companyId === auth.activeCompanyId)?.companyName || 'Empresa activa'}
              userName={auth.firstName?.trim() || auth.email}
              isAdmin={isAdmin}
              onNavigate={goToSection}
              onSearch={(query) => {
                if (query.length < 2) { setToast('Escribe al menos 2 caracteres para buscar oportunidades.'); return; }
                setSearch(query);
                setSearchResults(null);
                setPage(1);
                goToSection('Buscar oportunidades');
              }}
            />
          )}

          {/* SECTION: BUSCAR OPORTUNIDADES (Stitch 2 screen) */}
          {section === 'Buscar oportunidades' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <div className="text-[11px] font-bold text-[#5636D9] uppercase tracking-wider mb-1">
                    Mercado Público
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-[#171A24] tracking-tight">
                    Buscar Oportunidades
                  </h1>
                  <p className="text-sm text-[#5D6472] mt-1">
                    Encuentra licitaciones y compras ágiles mediante búsqueda semántica asistida y filtros combinables.
                  </p>
                </div>

              </div>

              {/* Search and filters */}
              <div className="opportunity-search-panel">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runSearch(search, 1);
                  }}
                  className="opportunity-search-form"
                >
                  <div className="opportunity-query-wrap">
                    <Search size={21} aria-hidden="true" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Describe qué ofrece tu empresa... Ej: Insumos de laboratorio en Santiago o Mantención de transformadores"
                      aria-label="Describe qué oportunidad buscas"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchLoading}
                    className="opportunity-search-submit"
                  >
                    {searchLoading ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />}
                    Buscar
                  </button>
                </form>

                {/* Example query chips */}
                <div className="opportunity-search-examples">
                  <span>Prueba buscar:</span>
                  {[
                    'Equipamiento médico y quirúrgico',
                    'Servicios de aseo en hospitales',
                    'Molinos y maquinaria industrial',
                    'Obras civiles y edificación',
                  ].map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => {
                        setSearch(ex);
                        void runSearch(ex, 1);
                      }}
                      className="opportunity-example-chip"
                    >
                      {ex}
                    </button>
                  ))}
                </div>

                <div className="opportunity-filter-presets" aria-label="Filtros rápidos de fecha de cierre">
                  <span>Atajos:</span>
                  {[7, 30].map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => {
                        const start = new Date();
                        start.setHours(0, 0, 0, 0);
                        const end = new Date(start);
                        end.setDate(end.getDate() + days);
                        const toISO = (date: Date) => {
                          const offset = date.getTimezoneOffset();
                          return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
                        };
                        setCloseAfterFilter(toISO(start));
                        setCloseBeforeFilter(toISO(end));
                        setStateFilter('5');
                      }}
                      className="opportunity-preset-chip"
                    >
                      Cierres en {days} días
                    </button>
                  ))}
                </div>

                <div className="opportunity-filter-heading">
                  <div className="opportunity-filter-title">
                    <strong>Filtros</strong>
                    <span>Combina criterios admitidos por el buscador</span>
                    {(Number(Boolean(matchLevelFilter)) + Number(Boolean(stateFilter)) + Number(Boolean(regionFilter.trim())) + Number(Boolean(modalityFilter)) + Number(Boolean(closeAfterFilter)) + Number(Boolean(closeBeforeFilter))) > 0 && (
                      <span className="opportunity-active-count">
                        {Number(Boolean(matchLevelFilter)) + Number(Boolean(stateFilter)) + Number(Boolean(regionFilter.trim())) + Number(Boolean(modalityFilter)) + Number(Boolean(closeAfterFilter)) + Number(Boolean(closeBeforeFilter))} filtros activos
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="opportunity-clear-filters"
                    disabled={!matchLevelFilter && !stateFilter && !regionFilter && !modalityFilter && !closeAfterFilter && !closeBeforeFilter}
                    onClick={() => {
                      setMatchLevelFilter('');
                      setStateFilter('');
                      setRegionFilter('');
                      setModalityFilter('');
                      setCloseAfterFilter('');
                      setCloseBeforeFilter('');
                    }}
                  >
                    Limpiar filtros
                  </button>
                </div>

                <div className="opportunity-filter-grid">
                  <div className="opportunity-filter-field">
                    <label htmlFor="opportunity-match-level">Nivel de coincidencia</label>
                    <select
                      id="opportunity-match-level"
                      value={matchLevelFilter}
                      onChange={(e) => setMatchLevelFilter(e.target.value)}
                    >
                      {SEARCH_FILTER_OPTIONS.matchLevels.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </div>
                  <div className="opportunity-filter-field">
                    <label htmlFor="opportunity-status">Estado</label>
                    <select
                      id="opportunity-status"
                      value={stateFilter}
                      onChange={(e) => setStateFilter(e.target.value)}
                    >
                      {SEARCH_FILTER_OPTIONS.states.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </div>
                  <div className="opportunity-filter-field">
                    <label htmlFor="opportunity-region">Región</label>
                    <input
                      id="opportunity-region"
                      value={regionFilter}
                      onChange={(e) => setRegionFilter(e.target.value)}
                      placeholder="Ej. Metropolitana"
                    />
                  </div>
                  <div className="opportunity-filter-field">
                    <label htmlFor="opportunity-modality">Tipo de proceso</label>
                    <select id="opportunity-modality" value={modalityFilter} onChange={(e) => setModalityFilter(e.target.value)}>
                      {SEARCH_FILTER_OPTIONS.modalities.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </div>
                  <div className="opportunity-filter-field">
                    <label htmlFor="opportunity-close-after">Cierre desde</label>
                    <input id="opportunity-close-after" type="date" value={closeAfterFilter} onChange={(e) => setCloseAfterFilter(e.target.value)} />
                  </div>
                  <div className="opportunity-filter-field">
                    <label htmlFor="opportunity-close-before">Cierre hasta</label>
                    <input id="opportunity-close-before" type="date" value={closeBeforeFilter} onChange={(e) => setCloseBeforeFilter(e.target.value)} />
                  </div>
                </div>

                {(matchLevelFilter || stateFilter || regionFilter.trim() || modalityFilter || closeAfterFilter || closeBeforeFilter) && (
                  <div className="opportunity-active-chips" aria-label="Filtros activos">
                    <span>Aplicados</span>
                    {matchLevelFilter && <button type="button" onClick={() => setMatchLevelFilter('')}>Coincidencia: {matchLevelFilter === 'high' ? 'Alta' : matchLevelFilter === 'medium' ? 'Media' : 'Exploratoria'} <X size={14} /></button>}
                    {stateFilter && <button type="button" onClick={() => setStateFilter('')}>Estado: {stateFilter === '5' ? 'Publicada' : stateFilter === '6' ? 'Cerrada' : stateFilter === '8' ? 'Adjudicada' : 'Desierta'} <X size={14} /></button>}
                    {regionFilter.trim() && <button type="button" onClick={() => setRegionFilter('')}>Región: {regionFilter.trim()} <X size={14} /></button>}
                    {modalityFilter && <button type="button" onClick={() => setModalityFilter('')}>Tipo: {modalityFilter === 'agile' ? 'Compra Ágil' : modalityFilter === 'private' ? 'Privada' : 'Pública'} <X size={14} /></button>}
                    {closeAfterFilter && <button type="button" onClick={() => setCloseAfterFilter('')}>Desde: {closeAfterFilter} <X size={14} /></button>}
                    {closeBeforeFilter && <button type="button" onClick={() => setCloseBeforeFilter('')}>Hasta: {closeBeforeFilter} <X size={14} /></button>}
                  </div>
                )}

                <div className="opportunity-filter-footer">
                  <span><span className="opportunity-info-mark">i</span> El tipo de proceso y el rango de cierre se aplican al buscar.</span>
                  <button
                    type="button"
                    onClick={() => void runSearch(search, 1)}
                    disabled={searchLoading || search.trim().length < 2}
                    className="opportunity-apply-filters"
                  >
                    <Filter size={16} /> Aplicar filtros
                  </button>
                </div>
              </div>

              <div className="search-results-toolbar">
                <div className="search-view-toggle" role="group" aria-label="Vista de resultados">
                  <button type="button" aria-pressed={searchView === 'board'} onClick={() => setSearchView('board')}><LayoutDashboard size={16} /> Tablero</button>
                  <button type="button" aria-pressed={searchView === 'list'} onClick={() => setSearchView('list')}><List size={16} /> Lista</button>
                </div>
                {searchResults && <div className="search-results-summary">
                  <span><b>{Number(searchResults.total ?? 0).toLocaleString('es-CL')}</b> coincidencias en el índice · se muestran {searchResults.items?.length ?? 0} en esta página (página {page})</span>
                  <span>Match: puntaje de relevancia textual, no probabilidad de adjudicación.</span>
                  {searchResults.coverage?.detailsMissing > 0 && <span role="status">Índice parcial: faltan detalles oficiales de {Number(searchResults.coverage.detailsMissing).toLocaleString('es-CL')} oportunidades vigentes.</span>}
                  {!searchResults.coverage && <span role="status">Cobertura del índice no disponible; los resultados podrían ser parciales.</span>}
                  {searchResults.coverage?.listingSyncStale && <span role="status">La sincronización oficial no se completó en los últimos 90 minutos; el índice puede estar desactualizado.</span>}
                </div>}
              </div>

              {/* Search Results View */}
              {searchError ? (
                <div className="search-error-state" role="alert">
                  <strong>No pudimos completar la búsqueda</strong>
                  <span>{searchError}</span>
                  <button type="button" onClick={() => void runSearch(search, page)} disabled={searchLoading || search.trim().length < 2}>Reintentar</button>
                </div>
              ) : searchLoading ? (
                <div className="p-12 text-center text-sm text-[#5D6472] bg-white rounded-xl border border-[#E1E4EA]">
                  <LoaderCircle size={24} className="spin mx-auto text-[#5636D9] mb-2" />
                  Buscando oportunidades en Mercado Público…
                </div>
              ) : !searchResults?.items?.length ? (
                <div className="p-12 text-center bg-white rounded-2xl border border-[#E1E4EA] space-y-3">
                  <FileSearch size={24} className="mx-auto text-[#8A92A6]" />
                  <h3 className="font-bold text-base text-[#171A24]">
                    {search.trim().length < 2 ? 'Describe qué oportunidad buscas' : 'No se encontraron licitaciones'}
                  </h3>
                  <p className="text-xs text-[#5D6472]">
                    {search.trim().length < 2
                      ? 'Escribe al menos 2 caracteres o elige uno de los ejemplos para iniciar la búsqueda.'
                      : 'Prueba ajustando los términos o limpiando los filtros aplicados.'}
                  </p>
                </div>
              ) : searchView === 'list' ? (
                <div className="bg-white rounded-xl border border-[#E1E4EA] shadow-sm overflow-hidden">
                  <div className="search-results-table-wrap" role="region" aria-label="Resultados de búsqueda" tabIndex={0}>
                    <table className="search-results-table text-left text-xs">
                      <colgroup>
                        <col style={{ width: '24%' }} />
                        <col style={{ width: '15%' }} />
                        <col style={{ width: '13%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '12%' }} />
                        <col style={{ width: '16%' }} />
                      </colgroup>
                      <thead className="bg-[#F8F9FA] border-b border-[#E1E4EA] text-[#5D6472] font-semibold">
                        <tr>
                          <th className="py-3 px-4">OPORTUNIDAD</th>
                          <th className="py-3 px-4">ORGANISMO</th>
                          <th className="py-3 px-4">MONTO ESTIMADO</th>
                          <th className="py-3 px-4">CIERRE</th>
                          <th className="py-3 px-4">ESTADO</th>
                          <th className="py-3 px-4">RELEVANCIA</th>
                          <th className="py-3 px-4 text-right">ACCIONES</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E1E4EA]">
                        {searchResults.items.map((item: any) => (
                          <tr key={item.codigo_externo} className="hover:bg-gray-50 transition-colors">
                            <td className="search-col-opportunity py-3 px-4">
                              <button
                                onClick={() => void openDetail(item.codigo_externo)}
                                className="search-opportunity-title font-bold text-[#171A24] hover:text-[#5636D9] text-left"
                                title={item.nombre || 'Nombre no disponible'}
                                aria-label={`Abrir ficha: ${item.nombre || 'Nombre no disponible'}`}
                              >
                                {item.nombre || 'Nombre no disponible'}
                              </button>
                              <span className="font-mono text-[11px] text-[#8A92A6]">{item.codigo_externo}</span>
                            </td>
                            <td className="search-col-organism py-3 px-4 text-[#5D6472]">
                              <span title={item.organismo || 'Organismo no informado'}>{item.organismo || 'Organismo no informado'}</span>
                            </td>
                            <td className="search-col-amount py-3 px-4 font-semibold text-[#171A24]">{searchAmountLabel(item.monto_estimado, item.moneda, item.monto_estado)}</td>
                            <td className="search-col-close py-3 px-4 text-[#5D6472]">{item.fecha_cierre ? dateFmt(item.fecha_cierre) : 'Cierre no informado'}</td>
                            <td className="search-col-status py-3 px-4">
                              <span title={item.availabilityLabel || (item.codigo_estado == null ? 'Estado no informado' : statusNames[item.codigo_estado] ?? `Estado ${item.codigo_estado}`)}><StatusBadge state={item.codigo_estado} availabilityLabel={item.availabilityLabel} availabilityStatus={item.availabilityStatus} /></span>
                            </td>
                            <td className="search-col-match py-3 px-4">
                              <div className="search-match-cell" title={searchMatchEvidence(item.evidence)}>
                                <span className="search-match-score">{searchMatchLabel(item.compatibility)}</span>
                                <small>{searchMatchEvidence(item.evidence)}</small>
                              </div>
                            </td>
                            <td className="search-col-actions py-3 px-4">
                              <div>
                                <button
                                  type="button"
                                  onClick={() => void saveOpportunity(item.codigo_externo)}
                                  className="search-action-save text-xs text-[#5D6472] hover:text-[#5636D9] font-medium"
                                  title="Guardar en seguimiento"
                                >
                                  Guardar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void openDetail(item.codigo_externo)}
                                  className="search-action-detail text-xs text-[#5636D9] font-semibold hover:underline"
                                >
                                  Ver ficha
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="search-results-cards search-results-cards-mobile">
                    {searchResults.items.map((item: any) => (
                      <article key={item.codigo_externo} className="search-result-card">
                        <div className="search-result-card-heading">
                          <button type="button" onClick={() => void openDetail(item.codigo_externo)} className="search-result-card-title" title={item.nombre || 'Nombre no disponible'}>{item.nombre || 'Nombre no disponible'}</button>
                          <span className="search-result-card-code">{item.codigo_externo}</span>
                        </div>
                        <dl className="search-result-card-facts">
                          <div><dt>Organismo</dt><dd>{item.organismo || 'Organismo no informado'}</dd></div>
                          <div><dt>Monto</dt><dd>{searchAmountLabel(item.monto_estimado, item.moneda, item.monto_estado)}</dd></div>
                          <div><dt>Cierre</dt><dd>{item.fecha_cierre ? dateFmt(item.fecha_cierre) : 'Cierre no informado'}</dd></div>
                          <div><dt>Estado</dt><dd title={item.availabilityLabel || undefined}><StatusBadge state={item.codigo_estado} availabilityLabel={item.availabilityLabel} availabilityStatus={item.availabilityStatus} /></dd></div>
                        </dl>
                        <div className="search-result-card-match">
                          <span className="search-match-score">Match {searchMatchLabel(item.compatibility)}</span>
                          <span>{searchMatchEvidence(item.evidence)}</span>
                        </div>
                        <div className="search-result-card-actions">
                          <button type="button" onClick={() => void saveOpportunity(item.codigo_externo)} className="search-action-save">Guardar</button>
                          <button type="button" onClick={() => void openDetail(item.codigo_externo)} className="search-action-detail">Ver ficha <ArrowRight size={14} /></button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="search-results-cards search-results-cards-board">
                  {searchResults.items.map((item: any) => (
                    <article key={item.codigo_externo} className="search-result-card">
                      <div className="search-result-card-heading">
                        <button type="button" onClick={() => void openDetail(item.codigo_externo)} className="search-result-card-title" title={item.nombre || 'Nombre no disponible'}>{item.nombre || 'Nombre no disponible'}</button>
                        <span className="search-result-card-code">{item.codigo_externo}</span>
                      </div>
                      <dl className="search-result-card-facts">
                        <div><dt>Organismo</dt><dd>{item.organismo || 'Organismo no informado'}</dd></div>
                        <div><dt>Monto</dt><dd>{searchAmountLabel(item.monto_estimado, item.moneda, item.monto_estado)}</dd></div>
                        <div><dt>Cierre</dt><dd>{item.fecha_cierre ? dateFmt(item.fecha_cierre) : 'Cierre no informado'}</dd></div>
                        <div><dt>Estado</dt><dd title={item.availabilityLabel || undefined}><StatusBadge state={item.codigo_estado} availabilityLabel={item.availabilityLabel} availabilityStatus={item.availabilityStatus} /></dd></div>
                      </dl>
                      <div className="search-result-card-match">
                        <span className="search-match-score">Match {searchMatchLabel(item.compatibility)}</span>
                        <span>{searchMatchEvidence(item.evidence)}</span>
                      </div>
                      <div className="search-result-card-actions">
                        <button type="button" onClick={() => void saveOpportunity(item.codigo_externo)} className="search-action-save">Guardar</button>
                        <button type="button" onClick={() => void openDetail(item.codigo_externo)} className="search-action-detail">Ver ficha <ArrowRight size={14} /></button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {/* Pagination */}
              {searchResults?.pages > 1 && (
                <div className="flex items-center justify-between text-xs text-[#5D6472] pt-3">
                  <span>Página {page} de {searchResults.pages}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1 || searchLoading}
                      onClick={() => void runSearch(search, page - 1)}
                      className="px-3 py-1.5 rounded-lg border border-[#E1E4EA] bg-white hover:bg-gray-50 disabled:opacity-50"
                    >
                      Anterior
                    </button>
                    <button
                      type="button"
                      disabled={page >= searchResults.pages || searchLoading}
                      onClick={() => void runSearch(search, page + 1)}
                      className="px-3 py-1.5 rounded-lg border border-[#E1E4EA] bg-white hover:bg-gray-50 disabled:opacity-50"
                    >
                      Siguiente
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {section === 'Agentes IA' && (
            <AIAgentsWorkspace
              key={auth.activeCompanyId ?? 'no-company'}
              companyId={auth.activeCompanyId}
              companyName={auth.memberships.find((membership) => membership.companyId === auth.activeCompanyId)?.companyName ?? null}
              onOpen={(code) => void openDetail(code)}
              onSave={saveOpportunity}
              onNavigate={goToSection}
            />
          )}

          {/* SECTION: INTELIGENCIA DE MERCADO (Stitch 4) */}
          {section === 'Inteligencia de mercado' && (
            <MarketAnalytics
              summary={summary}
              health={health}
              error={error}
              onOpenListing={(code) => void openDetail(code)}
              onViewListings={() => goToSection('Buscar oportunidades')}
              onOpenAnalytics={() => goToSection('Analítica')}
              onRetry={() => void refresh()}
            />
          )}

          {section === 'Analítica' && (
            <AnalyticsWorkspace
              key={auth.activeCompanyId}
              request={api}
              csrfToken={auth.csrfToken}
            />
          )}

          {/* SECTION: SEGUIMIENTO (Stitch 5) */}
          {(section === 'Seguimiento' || section === 'Calendario') && (
            <TrackingWorkspace
              key={`${auth.activeCompanyId}:${section}`}
              calendar={section === 'Calendario'}
              onOpen={(code) => void openDetail(code)}
              onChanged={() => void refreshAlertCounts()}
              csrfToken={auth.csrfToken}
              canEditTeam={auth.role === 'admin' || auth.role === 'collaborator'}
            />
          )}

          {/* SECTION: ALERTAS & BUSQUEDAS GUARDADAS (Stitch 6) */}
          {section === 'Alertas' && (
            <AlertsPage
              items={alerts}
              overview={alertOverview}
              filter={alertsFilter}
              onFilter={(val) => setAlertsFilter(val)}
              onRead={(id) => {
                void api(`/api/alerts/${id}/read`, { method: 'POST' }).then(() => {
                  setAlerts((curr) => alertsFilter === 'unread' || alertsFilter === 'pending'
                    ? curr.filter((item) => item.id !== id)
                    : curr.map((item) => (item.id === id ? { ...item, readAt: new Date().toISOString() } : item)));
                  void refreshAlertCounts();
                });
              }}
              onDismiss={(id) => {
                void api(`/api/alerts/${id}/dismiss`, { method: 'POST' }).then(() => {
                  setAlerts((curr) => curr.filter((it) => it.id !== id));
                  void refreshAlertCounts();
                });
              }}
              onOpen={(item) => {
                if (item.type === 'new_match' && !item.readAt) {
                  void api(`/api/alerts/${item.id}/read`, { method: 'POST' }).then(() => {
                    setAlerts((curr) => curr.filter((entry) => entry.id !== item.id));
                    void refreshAlertCounts();
                  });
                }
                void openDetail(item.code);
              }}
              onGoToTracking={() => goToSection('Seguimiento')}
              onRunSearch={async () => {
                const result = await api<{ evaluated: number; created: number; configured: boolean; locked: boolean }>('/api/company/proactive-search/run', { method: 'POST' });
                if (result.locked) throw new Error('Ya hay una búsqueda automática en curso. Intenta de nuevo en un momento.');
                await loadAlerts(alertsFilter);
                return result;
              }}
              canRunSearch={auth.role === 'admin' || auth.role === 'collaborator'}
              loading={alertsLoading}
              error={alertsError}
              csrfToken={auth.csrfToken}
              canManageCompany={auth.role === 'admin'}
              canManageAutomation={auth.role === 'admin' || auth.role === 'collaborator'}
            />
          )}

          {/* SECTION: MI EMPRESA (Stitch 7 & 8) */}
          {section === 'Mi empresa' && (
            <CompanyWorkspace
              onSaved={() => void refresh()}
              csrfToken={auth.csrfToken}
              canEdit={auth.role === 'admin'}
              canEditKeywords={auth.activeCompanyId !== null}
              canEditCoverage={auth.activeCompanyId !== null}
            />
          )}

          {section === 'Precios base' && (
            <PriceBookWorkspace csrfToken={auth.csrfToken} canEdit={auth.role === 'admin' || auth.role === 'collaborator'} />
          )}

          {/* SECTION: EQUIPO Y ACCESOS (Stitch 7 RBAC) */}
          {section === 'Equipo y accesos' && (
            <CompanyTeamManagement role={auth.role} csrfToken={auth.csrfToken} />
          )}

          {section === 'Cuentas de usuario' && isPlatformAdmin && (
            <PlatformUsers csrfToken={auth.csrfToken} />
          )}

          {/* SECTION: CONFIGURACION GENERAL */}
          {section === 'Configuración' && (
            <div className="space-y-6">
              <div className="border-b border-[#E1E4EA] pb-3">
                <div className="text-[11px] font-bold text-[#5636D9] uppercase tracking-wider mb-1">
                  Operación del Servidor
                </div>
                <h1 className="text-2xl font-bold text-[#171A24]">Configuración de Sincronización</h1>
                <p className="text-xs text-[#5D6472] mt-0.5">
                  Gestión del recolector diario y conexión oficial a ChileCompra.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white rounded-xl border border-[#E1E4EA] p-5 shadow-sm space-y-3">
                  <h3 className="font-bold text-sm text-[#171A24] flex items-center gap-2">
                    <Clock3 size={17} className="text-[#5636D9]" /> Sincronizador Diario
                  </h3>
                  <div className="space-y-2 text-xs text-[#5D6472]">
                    <p>Horario de Chile: America/Santiago. Procesa las licitaciones por fecha.</p>
                    <div className="p-3 rounded-lg bg-[#F8F9FA] border border-[#E1E4EA] space-y-1">
                      <div className="flex justify-between">
                        <span>Última sincronización exitosa:</span>
                        <b className="text-[#171A24]">
                          {config?.ultimaFechaExitosa ? dateTimeFmt(config.ultimaFechaExitosa) : 'Sin fecha registrada'}
                        </b>
                      </div>
                      <div className="flex justify-between">
                        <span>Fechas pendientes:</span>
                        <b className="text-[#171A24]">{config?.dailySync?.pendingDays ?? 0}</b>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-[#E1E4EA] p-5 shadow-sm space-y-3">
                  <h3 className="font-bold text-sm text-[#171A24] flex items-center gap-2">
                    <Database size={17} className="text-[#5636D9]" /> Base de Datos y API
                  </h3>
                  <div className="space-y-2 text-xs text-[#5D6472]">
                    <p>Las credenciales del ticket API de Mercado Público residen en el archivo .env del servidor.</p>
                    <div className="p-3 rounded-lg bg-[#F8F9FA] border border-[#E1E4EA] space-y-1">
                      <div className="flex justify-between">
                        <span>Conexión MySQL:</span>
                        <b className="text-[#5636D9]">Conectada</b>
                      </div>
                      <div className="flex justify-between">
                        <span>Ticket API Mercado Público:</span>
                        <b className={health?.apiConfigured ? 'text-[#5636D9]' : 'text-amber-700'}>
                          {health?.apiConfigured ? 'Válido' : 'Requiere ticket en .env'}
                        </b>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION: CENTRO DE PRUEBAS (Isolated Sandbox, Stitch screen) */}
          {section === 'Centro de Pruebas' && isPlatformAdmin && (
            <SandboxCenter onBackToApp={() => goToSection('Resumen')} />
          )}
          {section === 'Enriquecimiento de búsqueda' && isPlatformAdmin && (
            <EnrichmentAdmin csrfToken={auth.csrfToken} />
          )}
        </main>
      </div>

      {/* Fixed Toast Banner */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#171A24] text-white text-xs px-4 py-3 rounded-xl shadow-xl flex items-center gap-3">
          <span>{toast}</span>
          <button onClick={() => setToast('')} className="text-gray-400 hover:text-white">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Listing Detail Drawer/Modal */}
      {selected && (
        <ListingDetailModal
          listing={selected}
          companyId={auth.activeCompanyId ?? 0}
          userId={auth.userId}
          csrfToken={auth.csrfToken}
          canEditTeam={auth.role === 'admin' || auth.role === 'collaborator'}
          loading={detailLoading}
          saved={selectedSaved}
          saving={detailSaving}
          onAnalyze={() => void analyzeListing(selected.CodigoExterno)}
          onSave={() => {
            setDetailSaving(true);
            void saveOpportunity(selected.CodigoExterno).finally(() => setDetailSaving(false));
          }}
          analysis={analysis}
          analysisLoading={analysisLoading}
          onGoToCompany={() => goToSection('Mi empresa')}
          onClose={closeDetail}
        />
      )}
    </div>
  );
}

export default App;
