import { DropdownSelect } from './DropdownSelect';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { LoaderCircle, Search, ShieldCheck, UserPlus, Users, CreditCard, Image as ImageIcon, RotateCcw, Upload } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { captureResource, queryView } from './captureResource';

type PlatformUser = {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  platformRole: 'user' | 'admin';
  companyRoles: Array<'admin' | 'collaborator'>;
  status: 'active' | 'suspended';
  emailVerifiedAt: string | null;
  createdAt: string;
};

const pageSize = 50;
type CompanyPlanRow = { companyId: number; companyName: string; plan: 'crece' | 'vuela' | 'brilla'; billingPeriod: 'monthly' | 'annual'; activeUsers: number; trackedOpportunities: number };
type PlanChangeRequest = { id: number; companyId: number; companyName: string; requestedPlan: CompanyPlanRow['plan']; billingPeriod: CompanyPlanRow['billingPeriod']; requestedAt: string; requesterFirstName: string; requesterLastName: string };
type BrandSettings = { isCustom: boolean; logoUrl: string | null; maxWidthPx: number; maxHeightPx: number; version: string };
const planLabels = { crece: 'Crece', vuela: 'Vuela', brilla: 'Brilla' } as const;

export function PlatformUsers({ csrfToken }: { csrfToken: string }) {
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [usersLoadError, setUsersLoadError] = useState('');
  const [usersHasLoaded, setUsersHasLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const [smtpChecking, setSmtpChecking] = useState(false);
  const [smtpResult, setSmtpResult] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [testResult, setTestResult] = useState('');
  const [testSending, setTestSending] = useState(false);
  const sendVerificationTest = async () => {
    if(testSending || testResult || !testEmail.trim())return;
    setTestSending(true);
    try {
      const response=await fetch('/api/platform/email/verification-test',{
        method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
        body:JSON.stringify({email:testEmail.trim()}),
      });
      const data=await response.json();
      setTestResult(response.ok && data.code==='SMTP_ACCEPTED' ? 'SMTP_ACCEPTED' : 'ENVIO_NO_CONFIRMADO: '+(typeof data.code==='string' && /^[A-Z0-9_]{1,80}$/.test(data.code)?data.code:'ERROR'));
    } catch {setTestResult('ENVIO_NO_CONFIRMADO');}
    finally {setTestSending(false);}
  };
  const checkSmtp = async () => {
    setSmtpChecking(true);
    setSmtpResult('');
    try {
      const response = await fetch('/api/platform/email/smtp-check', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'X-CSRF-Token': csrfToken },
      });
      const data = await response.json();
      const code = typeof data.code === 'string' && /^SMTP_[A-Z0-9_]{1,60}$/.test(data.code) ? data.code : 'DIAGNOSTICO_NO_DISPONIBLE';
      const stage = typeof data.stage === 'string' && /^(CONFIGURATION|CONNECT|GREETING|EHLO|STARTTLS|TLS|EHLO_TLS|AUTH|QUIT)$/.test(data.stage) ? ` · ${data.stage}` : '';
      setSmtpResult(code + stage);
    } catch {
      setSmtpResult('DIAGNOSTICO_NO_DISPONIBLE');
    } finally {
      setSmtpChecking(false);
    }
  };
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [platformRole, setPlatformRole] = useState<'user' | 'admin'>('user');
  const [companies, setCompanies] = useState<CompanyPlanRow[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [companiesHasLoaded, setCompaniesHasLoaded] = useState(false);
  const [companiesError, setCompaniesError] = useState('');
  const [planRequestsLoading, setPlanRequestsLoading] = useState(true);
  const [planRequestsHasLoaded, setPlanRequestsHasLoaded] = useState(false);
  const [planRequestsError, setPlanRequestsError] = useState('');
  const [planSaving, setPlanSaving] = useState<number | null>(null);
  const [planRequests, setPlanRequests] = useState<PlanChangeRequest[]>([]);
  const [requestAction, setRequestAction] = useState<number | null>(null);
  const [brandSettings, setBrandSettings] = useState<BrandSettings>({ isCustom: false, logoUrl: null, maxWidthPx: 180, maxHeightPx: 56, version: 'default' });
  const [brandLoading, setBrandLoading] = useState(true);
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandError, setBrandError] = useState('');
  const [brandNotice, setBrandNotice] = useState('');
  const [brandFile, setBrandFile] = useState<File | null>(null);
  const [brandPreview, setBrandPreview] = useState('');
  const [maxWidthPx, setMaxWidthPx] = useState(180);
  const [maxHeightPx, setMaxHeightPx] = useState(56);

  const loadBrandSettings = useCallback(async () => {
    setBrandLoading(true); setBrandError('');
    try {
      const response = await fetch('/api/brand', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo cargar la configuración de marca.');
      setBrandSettings(data);
      setMaxWidthPx(data.maxWidthPx);
      setMaxHeightPx(data.maxHeightPx);
    } catch (cause) { setBrandError(cause instanceof Error ? cause.message : 'No se pudo cargar la configuración de marca.'); }
    finally { setBrandLoading(false); }
  }, []);
  useEffect(() => { void loadBrandSettings(); }, [loadBrandSettings]);
  useEffect(() => {
    if (!brandFile) { setBrandPreview(''); return; }
    const url = URL.createObjectURL(brandFile);
    setBrandPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [brandFile]);

  const saveBrand = async (event: FormEvent) => {
    event.preventDefault();
    if (!brandFile) { setBrandError('Selecciona una imagen PNG, JPG o WebP antes de guardar.'); return; }
    setBrandSaving(true); setBrandError(''); setBrandNotice('');
    try {
      const form = new FormData();
      form.append('logo', brandFile);
      form.append('maxWidthPx', String(maxWidthPx));
      form.append('maxHeightPx', String(maxHeightPx));
      const response = await fetch('/api/platform/brand', { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': csrfToken }, body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo guardar el logo.');
      setBrandSettings(data.brand);
      setBrandFile(null);
      setBrandNotice('Logo de Leasy actualizado en todas las vistas.');
      window.dispatchEvent(new Event('leasy:brand-updated'));
    } catch (cause) { setBrandError(cause instanceof Error ? cause.message : 'No se pudo guardar el logo.'); }
    finally { setBrandSaving(false); }
  };

  const restoreBrand = async () => {
    if (!brandSettings?.isCustom || !window.confirm('¿Restaurar el logo predeterminado de Leasy en todas las vistas?')) return;
    setBrandSaving(true); setBrandError(''); setBrandNotice('');
    try {
      const response = await fetch('/api/platform/brand', { method: 'DELETE', credentials: 'same-origin', headers: { 'X-CSRF-Token': csrfToken } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo restaurar el logo predeterminado.');
      setBrandSettings(data.brand);
      setBrandFile(null);
      setMaxWidthPx(data.brand.maxWidthPx);
      setMaxHeightPx(data.brand.maxHeightPx);
      setBrandNotice('Logo predeterminado restaurado.');
      window.dispatchEvent(new Event('leasy:brand-updated'));
    } catch (cause) { setBrandError(cause instanceof Error ? cause.message : 'No se pudo restaurar el logo predeterminado.'); }
    finally { setBrandSaving(false); }
  };

  const loadUsers = useCallback(async (nextOffset = offset, search = query) => {
    setLoading(true);
    setUsersLoadError('');
    const result = await captureResource(async () => {
      const params = new URLSearchParams({ limit: String(pageSize), offset: String(nextOffset) });
      if (search.trim()) params.set('q', search.trim());
      const response = await fetch(`/api/platform/users?${params}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudieron cargar las cuentas.');
      return data;
    }, 'No se pudieron cargar las cuentas.');
    if (result.ok) {
      setUsers(result.value.users);
      setTotal(result.value.total);
      setOffset(nextOffset);
      setUsersHasLoaded(true);
    } else setUsersLoadError(result.error);
    setLoading(false);
  }, [offset, query]);

  useEffect(() => { void loadUsers(0, ''); }, []);

  const loadCompanies = useCallback(async () => {
    setCompaniesLoading(true);
    setCompaniesError('');
    const result = await captureResource(async () => {
      const response = await fetch('/api/platform/companies', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudieron cargar los planes.');
      return data;
    }, 'No se pudieron cargar las empresas.');
    if (result.ok) { setCompanies(result.value.companies ?? []); setCompaniesHasLoaded(true); }
    else setCompaniesError(result.error);
    setCompaniesLoading(false);
  }, []);

  const loadPlanRequests = useCallback(async () => {
    setPlanRequestsLoading(true);
    setPlanRequestsError('');
    const result = await captureResource(async () => {
      const response = await fetch('/api/platform/plan-requests', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo cargar la bandeja de solicitudes.');
      return data;
    }, 'No se pudo cargar la bandeja de solicitudes.');
    if (result.ok) { setPlanRequests(result.value.requests ?? []); setPlanRequestsHasLoaded(true); }
    else setPlanRequestsError(result.error);
    setPlanRequestsLoading(false);
  }, []);
  useEffect(() => { void loadCompanies(); void loadPlanRequests(); }, [loadCompanies, loadPlanRequests]);

  const changePlan = async (companyId: number, plan: CompanyPlanRow['plan']) => {
    setPlanSaving(companyId); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/platform/companies/${companyId}/plan`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify({ plan }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo cambiar el plan.');
      setCompanies(current => current.map(item => item.companyId === companyId ? { ...item, plan } : item));
      setNotice(`Plan ${planLabels[plan]} activado para ${companies.find(item => item.companyId === companyId)?.companyName ?? 'la empresa'}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cambiar el plan.'); }
    finally { setPlanSaving(null); }
  };

  const reviewPlanRequest = async (id: number, decision: 'approved' | 'rejected') => {
    setRequestAction(id); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/platform/plan-requests/${id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify({ decision }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo resolver la solicitud.');
      setNotice(decision === 'approved' ? 'Solicitud aprobada y plan activado.' : 'Solicitud rechazada.');
      await loadPlanRequests();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo resolver la solicitud.'); }
    finally { setRequestAction(null); }
  };

  const createAccount = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/platform/users', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ firstName, lastName, email, password, platformRole }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo crear la cuenta.');
      setFirstName('');
      setLastName('');
      setEmail('');
      setPassword('');
      setPlatformRole('user');
      setNotice(`Cuenta creada para ${data.user.email}. La contraseña inicial no se vuelve a mostrar.`);
      await loadUsers(0, query);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo crear la cuenta.');
    } finally {
      setSaving(false);
    }
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    void loadUsers(0, query);
  };

  const usersView = queryView({ loading, error: usersLoadError, hasLoaded: usersHasLoaded, count: users.length });
  const companiesView = queryView({ loading: companiesLoading, error: companiesError, hasLoaded: companiesHasLoaded, count: companies.length });
  const planRequestsView = queryView({ loading: planRequestsLoading, error: planRequestsError, hasLoaded: planRequestsHasLoaded, count: planRequests.length });

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E1E4EA] pb-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#5636D9]">
            <ShieldCheck size={15} /> Administración de plataforma
          </div>
          <h1 className="text-2xl font-bold text-[#171A24]">Cuentas de usuario</h1>
          <p className="mt-1 text-sm text-[#5D6472]">Consulta y crea cuentas de clientes y administradores de Leasy.</p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-[#E1E4EA] bg-white px-4 py-3 text-sm font-semibold text-[#303747]">
          <Users size={17} className="text-[#5636D9]" /> {total} cuentas
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

      <section className="rounded-2xl border border-[#E1E4EA] bg-white p-5">
        <h2 className="font-bold text-[#171A24]">Diagnóstico de correo SMTP</h2>
        <p className="mt-1 text-sm text-[#5D6472]">Comprueba conexión y autenticación sin enviar mensajes.</p>
        <button type="button" disabled={smtpChecking} onClick={() => void checkSmtp()} className="mt-3 rounded-lg bg-[#5636D9] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {smtpChecking ? 'Comprobando…' : 'Comprobar SMTP'}
        </button>
        {smtpResult && <p role="status" className="mt-3 text-sm font-semibold text-[#303747]">{smtpResult}</p>}
        <div className="mt-4 border-t border-[#E1E4EA] pt-4">
          <label className="block text-sm font-semibold" htmlFor="smtp-test-email">Correo verificado para prueba única</label>
          <input id="smtp-test-email" type="email" value={testEmail} onChange={e=>setTestEmail(e.target.value)} className="mt-2 rounded-lg border px-3 py-2" />
          <button type="button" disabled={testSending || !!testResult || !testEmail.trim()} onClick={()=>void sendVerificationTest()} className="ml-2 rounded-lg bg-[#5636D9] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Enviar prueba única</button>
          {testResult && <p role="status" className="mt-2 text-sm">{testResult}</p>}
        </div>
      </section>

      <section aria-labelledby="platform-brand-title" className="rounded-2xl border border-[#DDD6FE] bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-[#EEEAFD] pb-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F0EDFF] text-[#5636D9]"><ImageIcon size={19} /></span>
            <div><h2 id="platform-brand-title" className="font-bold text-[#171A24]">Logo global de Leasy</h2><p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#737D91]">Solo administradores de plataforma pueden actualizar la marca. El archivo y las medidas se guardan en la base de datos y se reflejan en navegación y acceso.</p></div>
          </div>
          <span className="rounded-full bg-[#EEF8F1] px-3 py-1 text-xs font-semibold text-[#18794E]">{brandSettings?.isCustom ? 'Logo personalizado activo' : 'Logo predeterminado activo'}</span>
        </div>
        {brandError && <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{brandError}</p>}
        {brandNotice && <p role="status" className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{brandNotice}</p>}
        {brandLoading ? <div role="status" className="flex items-center gap-2 py-5 text-sm text-[#5D6472]"><LoaderCircle size={17} className="animate-spin" /> Cargando marca actual…</div> : <form onSubmit={saveBrand} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="space-y-4">
            <label className="block space-y-1.5 text-sm font-medium text-[#4C5568]">Imagen del logo
              <input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" disabled={brandSaving} onChange={event => { setBrandError(''); setBrandFile(event.target.files?.[0] ?? null); }} className="block min-h-11 w-full rounded-xl border border-[#DCE1EA] bg-white p-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#F0EDFF] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#5636D9]" />
              <span className="block text-xs font-normal text-[#737D91]">PNG, JPG o WebP · máximo 2 MB. La imagen se valida antes de guardarse.</span>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium text-[#4C5568]">Ancho máximo (px)
                <input type="number" min={24} max={1000} step={1} required value={maxWidthPx} disabled={brandSaving} onChange={event => setMaxWidthPx(Number(event.target.value))} className="h-10 w-full rounded-lg border border-[#DCE1EA] px-3 text-sm outline-none focus:border-[#5636D9]" />
              </label>
              <label className="space-y-1 text-sm font-medium text-[#4C5568]">Alto máximo (px)
                <input type="number" min={16} max={600} step={1} required value={maxHeightPx} disabled={brandSaving} onChange={event => setMaxHeightPx(Number(event.target.value))} className="h-10 w-full rounded-lg border border-[#DCE1EA] px-3 text-sm outline-none focus:border-[#5636D9]" />
              </label>
            </div>
            <p className="text-xs text-[#737D91]">Ancho permitido: 24–1000 px. Alto permitido: 16–600 px. La imagen conserva su proporción.</p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={brandSaving || !brandFile} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#5636D9] px-4 text-sm font-semibold text-white hover:bg-[#4b2ec7] disabled:cursor-not-allowed disabled:opacity-50">{brandSaving ? <LoaderCircle size={16} className="animate-spin" /> : <Upload size={16} />}{brandSaving ? 'Guardando…' : 'Guardar logo'}</button>
              <button type="button" disabled={brandSaving || !brandSettings.isCustom} onClick={() => void restoreBrand()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#DCE1EA] px-4 text-sm font-semibold text-[#4C5568] hover:bg-[#F7F8FA] disabled:cursor-not-allowed disabled:opacity-50"><RotateCcw size={15} />Restaurar predeterminado</button>
            </div>
          </div>
          <aside className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[#D6DCE7] bg-[#F8F9FB] p-4" aria-label="Vista previa de la marca">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#737D91]">Vista previa</span>
            {brandPreview ? <img src={brandPreview} alt="Vista previa del logo seleccionado" className="block object-contain" style={{ maxWidth: `${maxWidthPx}px`, maxHeight: `${maxHeightPx}px` }} /> : <BrandLogo alt="Logo global actual" className="block object-contain" />}
            <span className="text-center text-[11px] text-[#737D91]">{brandFile ? brandFile.name : brandSettings.isCustom ? 'Logo personalizado actual' : 'Logo predeterminado de Leasy'}</span>
          </aside>
        </form>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#E1E4EA] bg-white shadow-sm">
        <div className="border-b border-[#E1E4EA] p-4"><h2 className="font-bold text-[#171A24]">Solicitudes de cambio de plan</h2><p className="mt-1 text-xs text-[#737D91]">La aprobación aplica el plan y sus cupos inmediatamente. No procesa cobros.</p></div>
        {planRequestsError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-red-700"><span>{planRequestsError}</span><button type="button" onClick={() => void loadPlanRequests()} className="rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold text-[#5636D9]">Reintentar solicitudes</button></div>}
        {planRequestsView === 'loading' ? <div role="status" className="p-5 text-sm text-[#5D6472]">Cargando solicitudes…</div> : planRequestsView === 'error' ? <div role="status" className="p-5 text-sm text-[#5D6472]">No se pudieron determinar las solicitudes pendientes.</div> : planRequestsView === 'empty' ? <div className="p-5 text-sm text-[#5D6472]">No hay solicitudes pendientes.</div> : <div className="divide-y divide-[#E9ECF1]">{planRequests.map(request => <div key={request.id} className="flex flex-wrap items-center justify-between gap-4 p-4"><div><b className="block text-sm text-[#171A24]">{request.companyName} · {planLabels[request.requestedPlan]}</b><span className="text-xs text-[#5D6472]">{request.billingPeriod === 'annual' ? 'Anual' : 'Mensual'} · Solicitó {`${request.requesterFirstName} ${request.requesterLastName}`.trim() || 'administrador de empresa'}</span><time className="block text-xs text-[#737D91]">{new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeStyle:'short'}).format(new Date(request.requestedAt))}</time></div><div className="flex gap-2"><button type="button" disabled={requestAction !== null} onClick={() => void reviewPlanRequest(request.id,'rejected')} className="rounded-lg border border-[#DCE1EA] px-3 py-2 text-xs font-semibold text-[#5D6472] disabled:opacity-50">Rechazar</button><button type="button" disabled={requestAction !== request.id && requestAction !== null} onClick={() => void reviewPlanRequest(request.id,'approved')} className="rounded-lg bg-[#5636D9] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{requestAction === request.id ? 'Procesando…' : 'Aprobar'}</button></div></div>)}</div>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#E1E4EA] bg-white shadow-sm">
        <div className="border-b border-[#E1E4EA] p-4"><div className="flex items-center gap-2"><CreditCard size={17} className="text-[#5636D9]"/><h2 className="font-bold text-[#171A24]">Planes por empresa</h2></div><p className="mt-1 text-xs text-[#737D91]">Activación manual sin cobros. Bajar de plan conserva los datos y accesos existentes; los cupos bloquean nuevas incorporaciones.</p></div>
        {companiesError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-6 text-sm text-red-700"><span>{companiesError}</span><button type="button" onClick={() => void loadCompanies()} className="rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold text-[#5636D9]">Reintentar empresas</button></div>}
        {companiesView === 'loading' ? <div role="status" className="p-6 text-sm text-[#5D6472]">Cargando empresas…</div> : companiesView === 'error' ? <div role="status" className="p-6 text-sm text-[#5D6472]">No se pudo determinar si hay empresas registradas.</div> : companiesView === 'empty' ? <div className="p-6 text-sm text-[#5D6472]">No hay empresas registradas.</div> : <div className="divide-y divide-[#E9ECF1]">{companies.map(company => <div key={company.companyId} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><b className="block text-sm text-[#171A24]">{company.companyName}</b><span className="text-xs text-[#737D91]">{company.activeUsers} usuarios activos · {company.trackedOpportunities} oportunidades en seguimiento · {company.billingPeriod === 'annual' ? 'Anual' : 'Mensual'}</span></div><label className="flex items-center gap-2 text-xs font-semibold text-[#5D6472]">Plan<DropdownSelect disabled={planSaving === company.companyId} value={company.plan} onChange={event => void changePlan(company.companyId, event.target.value as CompanyPlanRow['plan'])} className="h-10 rounded-lg border border-[#DCE1EA] bg-white px-3 text-sm text-[#171A24]"><option value="crece">Crece · Gratis</option><option value="vuela">Vuela · $49.900 + IVA</option><option value="brilla">Brilla · $79.900 + IVA</option></DropdownSelect>{planSaving === company.companyId && <LoaderCircle size={15} className="animate-spin"/>}</label></div>)}</div>}
      </section>

      <section className="rounded-2xl border border-[#E1E4EA] bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <UserPlus size={18} className="text-[#5636D9]" />
          <h2 className="font-bold text-[#171A24]">Crear cuenta</h2>
        </div>
        <form onSubmit={createAccount} className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1 text-sm font-medium text-[#4C5568]">Nombre
            <input required maxLength={100} value={firstName} onChange={(event) => setFirstName(event.target.value)} className="h-11 w-full rounded-xl border border-[#DCE1EA] px-3 text-[#171A24] outline-none focus:border-[#5636D9]" />
          </label>
          <label className="space-y-1 text-sm font-medium text-[#4C5568]">Apellido
            <input required maxLength={100} value={lastName} onChange={(event) => setLastName(event.target.value)} className="h-11 w-full rounded-xl border border-[#DCE1EA] px-3 text-[#171A24] outline-none focus:border-[#5636D9]" />
          </label>
          <label className="space-y-1 text-sm font-medium text-[#4C5568]">Correo electrónico
            <input required type="email" maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} className="h-11 w-full rounded-xl border border-[#DCE1EA] px-3 text-[#171A24] outline-none focus:border-[#5636D9]" />
          </label>
          <label className="space-y-1 text-sm font-medium text-[#4C5568]">Contraseña inicial (mínimo 12 caracteres)
            <input required type="password" minLength={12} maxLength={1024} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-11 w-full rounded-xl border border-[#DCE1EA] px-3 text-[#171A24] outline-none focus:border-[#5636D9]" />
          </label>
          <label className="space-y-1 text-sm font-medium text-[#4C5568]">Nivel de acceso
            <DropdownSelect value={platformRole} onChange={(event) => setPlatformRole(event.target.value as 'user' | 'admin')} className="h-11 w-full rounded-xl border border-[#DCE1EA] bg-white px-3 text-[#171A24] outline-none focus:border-[#5636D9]">
              <option value="user">Cliente</option>
              <option value="admin">Administrador de plataforma</option>
            </DropdownSelect>
          </label>
          <div className="flex items-end">
            <button disabled={saving} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#5636D9] px-5 text-sm font-semibold text-white hover:bg-[#4b2ec7] disabled:opacity-60">
              {saving ? <LoaderCircle size={17} className="animate-spin" /> : <UserPlus size={17} />}
              {saving ? 'Creando…' : 'Crear cuenta'}
            </button>
          </div>
        </form>
        <p className="mt-3 text-xs text-[#737D91]">La cuenta queda activa y verificada. Comparte la contraseña inicial con su titular por un canal seguro.</p>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#E1E4EA] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E1E4EA] p-4">
          <h2 className="font-bold text-[#171A24]">Todas las cuentas</h2>
          <form onSubmit={submitSearch} className="flex w-full max-w-md gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8A92A6]" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre o correo" className="h-10 w-full rounded-xl border border-[#DCE1EA] pl-9 pr-3 text-sm outline-none focus:border-[#5636D9]" />
            </div>
            <button className="h-10 rounded-xl border border-[#DCE1EA] px-4 text-sm font-semibold text-[#4C5568] hover:bg-[#F7F8FA]">Buscar</button>
          </form>
        </div>
        {usersLoadError && users.length > 0 && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-3 text-sm text-red-700"><span>{usersLoadError}</span><button type="button" onClick={() => void loadUsers(offset, query)} className="rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold text-[#5636D9]">Reintentar cuentas</button></div>}
        {usersView === 'loading' ? <div role="status" className="flex items-center justify-center gap-2 p-12 text-sm text-[#5D6472]"><LoaderCircle size={18} className="animate-spin" /> Cargando cuentas…</div> : usersView === 'error' ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-8 text-sm text-red-700"><span>{usersLoadError}</span><button type="button" onClick={() => void loadUsers(0, query)} className="rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold text-[#5636D9]">Reintentar cuentas</button></div> : usersView === 'empty' ? <div className="p-12 text-center text-sm text-[#737D91]">No hay cuentas para mostrar.</div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#F7F8FA] text-xs uppercase tracking-wide text-[#737D91]"><tr><th className="px-5 py-3">Usuario</th><th className="px-5 py-3">Nivel</th><th className="px-5 py-3">Estado</th><th className="px-5 py-3">Correo</th><th className="px-5 py-3">Creada</th></tr></thead>
              <tbody className="divide-y divide-[#E9ECF1]">
                {users.map((user) => <tr key={user.id}>
                  <td className="px-5 py-4"><div className="font-semibold text-[#202635]">{`${user.firstName} ${user.lastName}`.trim() || '—'}</div><div className="mt-0.5 text-xs text-[#737D91]">{user.email}</div></td>
                  <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.platformRole === 'admin' ? 'bg-violet-100 text-violet-800' : 'bg-slate-100 text-slate-700'}`}>{user.platformRole === 'admin' ? 'Administrador de plataforma' : 'Cliente'}</span>{user.companyRoles?.length > 0 && <small className="mt-1 block text-xs text-[#737D91]">Rol en empresa: {[...new Set(user.companyRoles)].map(role => role === 'admin' ? 'Administrador' : 'Editor de oportunidades').join(', ')}</small>}</td>
                  <td className="px-5 py-4 text-[#4C5568]">{user.status === 'active' ? 'Activa' : 'Suspendida'}</td>
                  <td className="px-5 py-4 text-[#4C5568]">{user.emailVerifiedAt ? 'Verificado' : 'Pendiente'}</td>
                  <td className="px-5 py-4 text-[#737D91]">{new Intl.DateTimeFormat('es-CL',{dateStyle:'medium'}).format(new Date(user.createdAt))}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-[#E1E4EA] px-5 py-3 text-xs text-[#737D91]">
          <span>{total ? `${offset + 1}–${Math.min(offset + users.length, total)} de ${total}` : '0 cuentas'}</span>
          <div className="flex gap-2"><button disabled={offset === 0 || loading} onClick={() => void loadUsers(Math.max(0, offset - pageSize), query)} className="rounded-lg border border-[#DCE1EA] px-3 py-1.5 disabled:opacity-40">Anterior</button><button disabled={offset + pageSize >= total || loading} onClick={() => void loadUsers(offset + pageSize, query)} className="rounded-lg border border-[#DCE1EA] px-3 py-1.5 disabled:opacity-40">Siguiente</button></div>
        </div>
      </section>
    </div>
  );
}
