import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock3, LoaderCircle, RefreshCw } from 'lucide-react';

type RefreshStatus = {
  state: 'current' | 'delayed' | 'unknown';
  lastUpdatedAt: string | null;
  nextUpdateAt: string | null;
  scheduleActive: boolean;
};
type Request = <T>(url: string) => Promise<T>;
const dateTime = (value: string | null) => value
  ? new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago' }).format(new Date(value))
  : 'Sin fecha confirmada';

export function OpportunityUpdateStatus({ request }: { request: Request }) {
  const [data, setData] = useState<RefreshStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await request<RefreshStatus>('/api/company/opportunity-refresh')); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo revisar la actualización.'); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { void load(); }, [load]);
  const status = data?.state === 'current' ? 'Actualización al día' : data?.state === 'delayed' ? 'Actualización con retraso' : 'Estado por confirmar';
  return <section className="mx-auto w-full max-w-3xl space-y-5" aria-labelledby="opportunity-update-title">
    <header className="border-b border-[#E1E4EA] pb-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[#5636D9]">Tu espacio de trabajo</p>
      <h1 id="opportunity-update-title" className="mt-1 text-2xl font-bold text-[#171A24]">Actualización de oportunidades</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5D6472]">Aquí puedes revisar cuándo se actualizó por última vez la información disponible para buscar oportunidades.</p>
    </header>
    <div className="rounded-2xl border border-[#E1E4EA] bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#171A24]">{data?.state === 'current' ? <CheckCircle2 size={19} className="text-emerald-700" /> : data?.state === 'delayed' ? <AlertCircle size={19} className="text-amber-700" /> : <Clock3 size={19} className="text-[#6B7280]" />}{loading ? 'Revisando actualización…' : status}</h2>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#E1E4EA] px-3 text-sm font-semibold text-[#4B5563] hover:bg-[#F8F9FA] disabled:opacity-60"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} />Revisar estado</button>
      </div>
      {error ? <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p> : <>
        <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-[#ECEEF2] pt-4 sm:grid-cols-2">
          <div><dt className="text-xs font-medium text-[#6B7280]">Última actualización confirmada</dt><dd className="mt-1 text-sm font-semibold text-[#202536]">{loading ? <LoaderCircle size={16} className="animate-spin" /> : dateTime(data?.lastUpdatedAt ?? null)}</dd></div>
          <div><dt className="text-xs font-medium text-[#6B7280]">Próxima actualización</dt><dd className="mt-1 text-sm font-semibold text-[#202536]">{loading ? '—' : data?.nextUpdateAt ? dateTime(data.nextUpdateAt) : 'No hay horario confirmado'}</dd></div>
        </dl>
        {!loading && data?.state === 'delayed' && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><strong>¿Qué puedes hacer?</strong><p className="mt-1">Vuelve a revisar más tarde. Si el retraso continúa, contacta al equipo de Leasy e incluye la hora de esta consulta. No necesitas cambiar la configuración de tu empresa.</p></div>}
        {!loading && data?.state === 'unknown' && <p className="mt-5 rounded-xl bg-[#F8F9FA] p-4 text-sm leading-6 text-[#5D6472]">Aún no hay una actualización confirmada o no existe un horario automático informado. Puedes seguir usando las oportunidades ya disponibles y volver a revisar este estado.</p>}
        <p className="mt-4 text-xs leading-5 text-[#7A8292]">El estado se calcula con la fecha de los últimos datos confirmados. La disponibilidad de campos y oportunidades depende de la información publicada por Mercado Público.</p>
      </>}
    </div>
  </section>;
}
