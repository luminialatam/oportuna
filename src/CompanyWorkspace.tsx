import { useEffect, useRef, useState, type FormEvent } from 'react';
import { companyWebsiteSeedFamilies, countUniqueCompanyTerms, getCompanySeedBulkActionLabel, getCompanySeedGroupSelection, getCompanySeedGroupSummary, mergeCompanyTerms, normalizeCompanyTerm, toggleCompanySeedGroupSelection } from './companyWebsiteSeeds';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Building2,
  ArrowUpRight,
  ChevronDown,
  CheckCircle2,
  Globe2,
  Hash,
  Info,
  LoaderCircle,
  MapPin,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Save,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
  LayoutDashboard,
  List,
} from 'lucide-react';

type Profile = {
  nombreComercial: string;
  razonSocial: string;
  rut: string;
  emailContacto: string;
  contactRole: string;
  organismosObjetivo: string[];
  modalidades: string[];
  telefono: string;
  direccion: string;
  comuna: string;
  regionPrincipal: string;
  descripcionComercial: string;
  actividad: string;
  rubros: string[];
  regiones: string[];
  sitioWeb: string;
  palabrasClave: string[];
  terminosExcluidos: string[];
  estados: number[];
};

type Product = {
  id?: number;
  nombre: string;
  categoria: string;
  descripcion: string;
  palabrasClave: string[];
  sinonimos: string[];
  terminosRelacionados: string[];
  aplicaciones: string[];
  exclusiones: string[];
  activo: boolean;
};

type Suggestions = {
  directSynonyms: string[];
  relatedTerms: string[];
  applications: string[];
  provider?: 'groq' | 'fallback';
};
type WebsiteSuggestions = {
  products: string[];
  industries: string[];
  keywords: string[];
};
type FieldErrors = Record<string, string>;

class RequestError extends Error {
  fieldErrors: FieldErrors;
  requestId: string;
  diagnosticCode: string;
  constructor(message: string, fieldErrors: unknown, requestId = '', diagnosticCode = '') {
    super(message);
    this.name = 'RequestError';
    this.fieldErrors = fieldErrors && typeof fieldErrors === 'object' ? fieldErrors as FieldErrors : {};
    this.requestId = requestId;
    this.diagnosticCode = diagnosticCode;
  }
}

const blankProfile: Profile = {
  nombreComercial: '',
  razonSocial: '',
  rut: '',
  emailContacto: '',
  contactRole: '',
  organismosObjetivo: [],
  modalidades: [],
  telefono: '',
  direccion: '',
  comuna: '',
  regionPrincipal: '',
  descripcionComercial: '',
  actividad: '',
  rubros: [],
  regiones: [],
  sitioWeb: '',
  palabrasClave: [],
  terminosExcluidos: [],
  estados: [5],
};

const blankProduct: Product = {
  nombre: '',
  categoria: '',
  descripcion: '',
  palabrasClave: [],
  sinonimos: [],
  terminosRelacionados: [],
  aplicaciones: [],
  exclusiones: [],
  activo: true,
};

const listValue = (value: string) =>
  value
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);

const profileListText = (value: string[] | null | undefined) => (value ?? []).join('\n');
const profileListValue = (value: string) =>
  value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

const websiteSuggestionCacheKey = (profile: Pick<Profile, 'nombreComercial' | 'sitioWeb'>) => {
  let host = '';
  try { host = new URL(profile.sitioWeb).hostname.toLocaleLowerCase('es-CL'); } catch { /* profile has no valid public URL yet */ }
  const company = normalizeCompanyTerm(profile.nombreComercial);
  return company && host ? `oportuna:website-suggestions:${encodeURIComponent(company)}:${encodeURIComponent(host)}` : '';
};

function parseWebsiteSuggestions(value: string | null): WebsiteSuggestions | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<WebsiteSuggestions>;
    const isStringList = (items: unknown) => Array.isArray(items) && items.every((item) => typeof item === 'string');
    if (!isStringList(parsed.products) || !isStringList(parsed.industries) || !isStringList(parsed.keywords)) return null;
    return { products: parsed.products as string[], industries: parsed.industries as string[], keywords: parsed.keywords as string[] };
  } catch { return null; }
}

function readCachedWebsiteSuggestions(profile: Pick<Profile, 'nombreComercial' | 'sitioWeb'>): WebsiteSuggestions | null {
  const key = websiteSuggestionCacheKey(profile);
  if (!key) return null;
  try { return parseWebsiteSuggestions(localStorage.getItem(key)); } catch { return null; }
}

function formatRutForDisplay(value: string) {
  const compact = value.trim().toUpperCase().replace(/[.\-\s]/g, '');
  if (!/^\d{1,8}[0-9K]$/.test(compact)) return value;
  const body = compact.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${body}-${compact.slice(-1)}`;
}

async function request<T>(url: string, options?: RequestInit, csrfToken = ''): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!['GET', 'HEAD', 'OPTIONS'].includes((options?.method ?? 'GET').toUpperCase()) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }
  const response = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  const contentType = response.headers.get('content-type') ?? '';
  const responseText = await response.text();
  let data: any;
  try {
    data = JSON.parse(responseText);
  } catch {
    const returnedHtml = /text\/html/i.test(contentType) || /^\s*<(?:!doctype\s+html|html|head|body)\b/i.test(responseText);
    const isWebsiteAnalysis = url.includes('/api/company/website-analysis');
    const message = returnedHtml
      ? isWebsiteAnalysis
        ? `El servidor devolvió una página HTML (HTTP ${response.status}) en vez de JSON. La ruta del asistente no está activa en el backend local; revisa el servidor del puerto 4000.`
        : `La API devolvió una página HTML (HTTP ${response.status}) en vez de JSON.`
      : `La API devolvió una respuesta que no es JSON válido (HTTP ${response.status}).`;
    throw new RequestError(message, {});
  }
  if (!response.ok) throw new RequestError(data.error || 'No fue posible completar la solicitud.', data.fieldErrors, typeof data.requestId === 'string' ? data.requestId : '', typeof data.diagnosticCode === 'string' ? data.diagnosticCode : '');
  return data as T;
}

export function CompanyWorkspace({
  onSaved,
  csrfToken,
  canEdit = true,
  canEditKeywords = canEdit,
  canEditCoverage = canEdit || canEditKeywords,
}: {
  onSaved: () => void;
  csrfToken: string;
  canEdit?: boolean;
  canEditKeywords?: boolean;
  canEditCoverage?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<'company' | 'catalog' | 'coverage'>('company');
  const [profile, setProfile] = useState<Profile>(blankProfile);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [profileListDraft, setProfileListDraft] = useState({
    rubros: '',
    regiones: '',
    palabrasClave: '',
    terminosExcluidos: '',
    organismosObjetivo: '',
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [keywordsBusy, setKeywordsBusy] = useState(false);
  const [coverageBusy, setCoverageBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggestionError, setSuggestionError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [product, setProduct] = useState<Product>(blankProduct);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [websiteSuggestions, setWebsiteSuggestions] = useState<WebsiteSuggestions | null>(null);
  const [selectedWebsiteSuggestions, setSelectedWebsiteSuggestions] = useState<WebsiteSuggestions>({ products: [], industries: [], keywords: [] });
  const [pendingCatalogNames, setPendingCatalogNames] = useState<string[]>([]);
  const [websiteAnalysisLoading, setWebsiteAnalysisLoading] = useState(false);
  const [websiteAnalysisError, setWebsiteAnalysisError] = useState('');
  const [websiteAnalysisNotice, setWebsiteAnalysisNotice] = useState('');
  const [companyFieldsOpen, setCompanyFieldsOpen] = useState(false);
  const [expandedWebsiteGroups, setExpandedWebsiteGroups] = useState<Record<string, boolean>>({});
  const [expandedSeedGroups, setExpandedSeedGroups] = useState<Record<string, boolean>>({});
  const [newKeyword, setNewKeyword] = useState('');
  const [showAllSavedKeywords, setShowAllSavedKeywords] = useState(false);
  const [focusKeywordEditor, setFocusKeywordEditor] = useState(false);
  const keywordEditorRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (activeTab !== 'catalog' || !focusKeywordEditor) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('company-keyword-editor')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      keywordEditorRef.current?.focus({ preventScroll: true });
      setFocusKeywordEditor(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab, focusKeywordEditor]);

  const load = async (search = '') => {
    setLoading(true);
    try {
      const [workspace, catalog] = await Promise.all([
        request<{ profile: Profile; products: Product[] }>('/api/company/profile'),
        request<{ items: Product[] }>(`/api/company/catalog?q=${encodeURIComponent(search)}`),
      ]);
      const loadedProfile = { ...blankProfile, ...workspace.profile };
      setProfile(loadedProfile);
      const cachedSuggestions = readCachedWebsiteSuggestions(loadedProfile);
      setWebsiteSuggestions(cachedSuggestions);
      const savedKeywords = new Set(loadedProfile.palabrasClave.map(normalizeCompanyTerm));
      const savedIndustries = new Set(loadedProfile.rubros.map(normalizeCompanyTerm));
      setSelectedWebsiteSuggestions(cachedSuggestions ? {
        products: cachedSuggestions.products.filter((term) => savedKeywords.has(normalizeCompanyTerm(term))),
        industries: canEdit ? cachedSuggestions.industries.filter((term) => savedIndustries.has(normalizeCompanyTerm(term))) : [],
        keywords: cachedSuggestions.keywords.filter((term) => savedKeywords.has(normalizeCompanyTerm(term))),
      } : { products: [], industries: [], keywords: [] });
      setProfileListDraft({
        rubros: profileListText(loadedProfile.rubros),
        regiones: profileListText(loadedProfile.regiones),
        palabrasClave: profileListText(loadedProfile.palabrasClave),
        terminosExcluidos: profileListText(loadedProfile.terminosExcluidos),
        organismosObjetivo: profileListText(loadedProfile.organismosObjetivo),
      });
      setProducts(catalog.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar el perfil de empresa.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const updateProfile = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setProfile((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => { const next = { ...current }; delete next[key]; return next; });
  };
  const updateProfileListDraft = (key: keyof typeof profileListDraft, value: string) => {
    setProfileListDraft((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => { const next = { ...current }; delete next[key]; return next; });
  };
  const fieldError = (field: string) => fieldErrors[field] ? (
    <p id={`${field}-error`} role="alert" className="mt-1 text-[11px] text-red-700">{fieldErrors[field]}</p>
  ) : null;

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    setError('');
    setNotice('');
    setFieldErrors({});
    try {
      const saved = await request<{ profile: Profile }>(
        '/api/company/profile',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...profile,
            rubros: profileListValue(profileListDraft.rubros),
            regiones: profileListValue(profileListDraft.regiones),
            palabrasClave: profileListValue(profileListDraft.palabrasClave),
            terminosExcluidos: profileListValue(profileListDraft.terminosExcluidos),
            organismosObjetivo: profileListValue(profileListDraft.organismosObjetivo),
          }),
        },
        csrfToken
      );
      const savedProfile = { ...blankProfile, ...saved.profile };
      setProfile(savedProfile);
      setProfileListDraft({
        rubros: profileListText(savedProfile.rubros),
        regiones: profileListText(savedProfile.regiones),
        palabrasClave: profileListText(savedProfile.palabrasClave),
        terminosExcluidos: profileListText(savedProfile.terminosExcluidos),
        organismosObjetivo: profileListText(savedProfile.organismosObjetivo),
      });
      setNotice('Perfil de empresa actualizado con éxito.');
      onSaved();
      void load(query);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el perfil.');
      setFieldErrors(e instanceof RequestError ? e.fieldErrors : {});
    } finally {
      setBusy(false);
    }
  };

  const saveCoverage = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEditCoverage) return;
    if (canEdit) {
      await saveProfile(event);
      return;
    }
    setCoverageBusy(true);
    setError('');
    setNotice('');
    setFieldErrors({});
    try {
      const result = await request<{ regiones: string[]; terminosExcluidos: string[]; organismosObjetivo: string[]; modalidades: string[] }>(
        '/api/company/coverage',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            regiones: profileListValue(profileListDraft.regiones),
            terminosExcluidos: profileListValue(profileListDraft.terminosExcluidos),
            organismosObjetivo: profileListValue(profileListDraft.organismosObjetivo),
            modalidades: profile.modalidades,
          }),
        },
        csrfToken
      );
      setProfile((current) => ({ ...current, regiones: result.regiones, terminosExcluidos: result.terminosExcluidos, organismosObjetivo: result.organismosObjetivo, modalidades: result.modalidades }));
      setProfileListDraft((current) => ({ ...current, regiones: profileListText(result.regiones), terminosExcluidos: profileListText(result.terminosExcluidos), organismosObjetivo: profileListText(result.organismosObjetivo) }));
      setNotice('Cobertura y exclusiones guardadas.');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la cobertura.');
      setFieldErrors(e instanceof RequestError ? e.fieldErrors : {});
    } finally {
      setCoverageBusy(false);
    }
  };

  const saveKeywords = async (keywords = profileListValue(profileListDraft.palabrasClave)): Promise<boolean> => {
    if (!canEditKeywords) return false;
    setKeywordsBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ palabrasClave: string[] }>(
        '/api/company/keywords',
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ palabrasClave: keywords }) },
        csrfToken
      );
      const value = profileListText(result.palabrasClave);
      updateProfileListDraft('palabrasClave', value);
      updateProfile('palabrasClave', result.palabrasClave);
      const savedKeys = new Set(result.palabrasClave.map(normalizeCompanyTerm));
      setSelectedWebsiteSuggestions((current) => ({
        ...current,
        products: current.products.filter((term) => savedKeys.has(normalizeCompanyTerm(term))),
        keywords: current.keywords.filter((term) => savedKeys.has(normalizeCompanyTerm(term))),
      }));
      setWebsiteAnalysisNotice('Palabras clave guardadas para la empresa.');
      setNotice('Palabras clave actualizadas.');
      onSaved();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron guardar las palabras clave.');
      return false;
    } finally {
      setKeywordsBusy(false);
    }
  };

  const resetProduct = () => {
    setProduct(blankProduct);
    setEditingId(null);
    setSuggestions(null);
    setSuggestionError('');
    setShowProductForm(false);
  };

  const setProductField = <K extends keyof Product>(key: K, value: Product[K]) =>
    setProduct((current) => ({ ...current, [key]: value }));

  const editProduct = (item: Product) => {
    setError('');
    setNotice('');
    setSuggestionError('');
    setEditingId(item.id ?? null);
    setProduct({ ...item });
    setSuggestions(null);
    setShowProductForm(true);
  };

  const saveProduct = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const url = editingId ? `/api/company/catalog/${editingId}` : '/api/company/catalog';
      const saved = await request<{ items: Product[] }>(
        url,
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(product),
        },
        csrfToken
      );
      setProducts(saved.items);
      setPendingCatalogNames((current) => current.filter((name) => name.toLocaleLowerCase('es-CL') !== product.nombre.trim().toLocaleLowerCase('es-CL')));
      resetProduct();
      setNotice(editingId ? 'Producto actualizado.' : 'Producto agregado al catálogo.');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el producto.');
    } finally {
      setBusy(false);
    }
  };

  const deleteProduct = async (id: number) => {
    if (!window.confirm('¿Eliminar este producto o servicio del catálogo?')) return;
    setBusy(true);
    try {
      await request(`/api/company/catalog/${id}`, { method: 'DELETE' }, csrfToken);
      await load(query);
      setNotice('Producto eliminado del catálogo.');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el producto.');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (item: Product) => {
    if (!item.id) return;
    setBusy(true);
    setError('');
    try {
      const saved = await request<{ items: Product[] }>(
        `/api/company/catalog/${item.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...item, activo: !item.activo }),
        },
        csrfToken
      );
      setProducts(saved.items);
      setNotice(
        item.activo ? 'Producto pausado del Match IA.' : 'Producto reactivado para el Match IA.'
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar el estado del producto.');
    } finally {
      setBusy(false);
    }
  };

  const suggest = async () => {
    if (product.nombre.trim().length < 2) {
      setSuggestionError('Ingresa un nombre de al menos 2 caracteres para pedir sugerencias de IA.');
      return;
    }
    setSuggesting(true);
    setSuggestionError('');
    setSuggestions(null);
    try {
      setSuggestions(
        await request<Suggestions>(
          '/api/company/catalog/suggestions',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              nombre: product.nombre,
              categoria: product.categoria || null,
              descripcion: product.descripcion || null,
            }),
          },
          csrfToken
        )
      );
    } catch (e) {
      setSuggestionError(e instanceof Error ? e.message : 'No se pudieron generar sugerencias.');
    } finally {
      setSuggesting(false);
    }
  };

  const analyzeWebsite = async () => {
    setWebsiteAnalysisError('');
    setWebsiteAnalysisNotice('');
    setWebsiteSuggestions(null);
    setSelectedWebsiteSuggestions({ products: [], industries: [], keywords: [] });
    if (!profile.sitioWeb.trim()) {
      setWebsiteAnalysisError('Agrega la URL HTTPS del sitio público en Datos de empresa antes de analizarlo.');
      setActiveTab('company');
      return;
    }
    setWebsiteAnalysisLoading(true);
    try {
      const result = await request<{ suggestions: WebsiteSuggestions }>('/api/company/website-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: profile.sitioWeb.trim() }),
      }, csrfToken);
      setWebsiteSuggestions(result.suggestions);
      const cacheKey = websiteSuggestionCacheKey(profile);
      if (cacheKey) {
        try { localStorage.setItem(cacheKey, JSON.stringify(result.suggestions)); } catch { /* suggestions still work if local storage is unavailable */ }
      }
      const savedKeywords = new Set(profileListValue(profileListDraft.palabrasClave).map(normalizeCompanyTerm));
      const savedIndustries = new Set(profileListValue(profileListDraft.rubros).map(normalizeCompanyTerm));
      setSelectedWebsiteSuggestions({
        products: result.suggestions.products.filter((term) => savedKeywords.has(normalizeCompanyTerm(term))),
        industries: canEdit ? result.suggestions.industries.filter((term) => savedIndustries.has(normalizeCompanyTerm(term))) : [],
        keywords: result.suggestions.keywords.filter((term) => savedKeywords.has(normalizeCompanyTerm(term))),
      });
      setWebsiteAnalysisNotice('Propuestas listas para revisar. Todavía no se han agregado al perfil ni al catálogo.');
    } catch (e) {
      setWebsiteAnalysisError(e instanceof TypeError
        ? 'No fue posible conectar con el backend local. Confirma que esté activo en el puerto 4000 y que Vite lo esté enviando correctamente.'
        : e instanceof Error ? e.message : 'No se pudo analizar el sitio.');
    } finally {
      setWebsiteAnalysisLoading(false);
    }
  };

  const toggleWebsiteSuggestion = (group: keyof WebsiteSuggestions, value: string) => {
    const valueKey = normalizeCompanyTerm(value);
    if (group === 'industries') {
      const currentRubros = new Set(profileListValue(profileListDraft.rubros).map(normalizeCompanyTerm));
      const selectedNewRubros = new Set(selectedWebsiteSuggestions.industries.map(normalizeCompanyTerm).filter((key) => !currentRubros.has(key)));
      if (!selectedWebsiteSuggestions.industries.some((term) => normalizeCompanyTerm(term) === valueKey) && !currentRubros.has(valueKey) && currentRubros.size + selectedNewRubros.size >= 70) return;
    }
    setSelectedWebsiteSuggestions((current) => ({
      ...current,
      [group]: current[group].some((item) => normalizeCompanyTerm(item) === valueKey)
        ? current[group].filter((item) => normalizeCompanyTerm(item) !== valueKey)
        : [...current[group], value],
    }));
  };

  const confirmWebsiteSuggestions = async () => {
    const selected = selectedWebsiteSuggestions;
    if (!selected.products.length && !selected.industries.length && !selected.keywords.length) return;
    if (!canEdit && canEditKeywords) {
      const keywordTerms = [...selected.products, ...selected.keywords];
      await saveKeywords(mergeCompanyTerms(profileListValue(profileListDraft.palabrasClave), keywordTerms).terms);
      return;
    }
    const currentRubroKeys = new Set(profileListValue(profileListDraft.rubros).map(normalizeCompanyTerm));
    const newIndustryKeys = new Set(selected.industries.map(normalizeCompanyTerm).filter((key) => !currentRubroKeys.has(key)));
    const newIndustryCount = newIndustryKeys.size;
    if (currentRubroKeys.size + newIndustryCount > 70) {
      setWebsiteAnalysisError('La selección supera el máximo actual de 70 rubros. Quita rubros del perfil o desmarca propuestas antes de confirmar.');
      return;
    }
    const mergedIndustries = mergeCompanyTerms(profileListValue(profileListDraft.rubros), selected.industries);
    const mergedKeywords = mergeCompanyTerms(profileListValue(profileListDraft.palabrasClave), selected.keywords);
    updateProfileListDraft('rubros', mergedIndustries.terms.join('\n'));
    updateProfileListDraft('palabrasClave', mergedKeywords.terms.join('\n'));
    setPendingCatalogNames((current) => {
      const byKey = new Map(current.map((term) => [normalizeCompanyTerm(term), term]));
      for (const term of selected.products) if (!byKey.has(normalizeCompanyTerm(term))) byKey.set(normalizeCompanyTerm(term), term);
      return [...byKey.values()];
    });
    setSelectedWebsiteSuggestions({ products: [], industries: [], keywords: [] });
    setWebsiteAnalysisNotice(`Selección agregada al borrador: ${mergedKeywords.added} frases agregadas y ${mergedKeywords.alreadyPresent} ya estaban en el perfil. Guarda el perfil y cada producto desde sus formularios para conservar los cambios.`);
  };

  const useSuggestion = (
    key: 'sinonimos' | 'terminosRelacionados' | 'aplicaciones',
    items: string[]
  ) =>
    setProduct((current) => ({
      ...current,
      [key]: [...new Set([...current[key], ...items])],
    }));

  const websiteSuggestionGroups = [
    { key: 'products', label: 'Productos y servicios', icon: <Package size={18} /> },
    { key: 'industries', label: 'Rubros comerciales', icon: <Tag size={18} /> },
    { key: 'keywords', label: 'Palabras clave sugeridas', icon: <Hash size={18} /> },
  ] as const;
  const activeCompanyName = profile.nombreComercial.trim().toLocaleLowerCase('es-CL');
  const websiteHost = (() => { try { return new URL(profile.sitioWeb).hostname.toLocaleLowerCase('es-CL'); } catch { return ''; } })();
  const showAndesSeedTerms = activeCompanyName.includes('andes organics') || websiteHost === 'andesorganics.cl' || websiteHost.endsWith('.andesorganics.cl');
  const currentKeywords = new Set(profileListValue(profileListDraft.palabrasClave).map(normalizeCompanyTerm));
  const savedKeywordDraft = profileListValue(profileListDraft.palabrasClave);
  const savedKeywordKeys = profile.palabrasClave.map(normalizeCompanyTerm);
  const keywordDraftChanged = JSON.stringify(savedKeywordDraft.map(normalizeCompanyTerm)) !== JSON.stringify(savedKeywordKeys);
  const currentRubros = new Set(profileListValue(profileListDraft.rubros).map(normalizeCompanyTerm));
  const availableRubros = Math.max(0, 70 - currentRubros.size);
  const selectedWebsiteSuggestionCount = countUniqueCompanyTerms([selectedWebsiteSuggestions.products, selectedWebsiteSuggestions.industries, selectedWebsiteSuggestions.keywords]);
  const selectedKeywordsAlreadySaved = selectedWebsiteSuggestions.industries.length === 0
    && selectedWebsiteSuggestions.products.length + selectedWebsiteSuggestions.keywords.length > 0
    && [...selectedWebsiteSuggestions.products, ...selectedWebsiteSuggestions.keywords]
      .every((term) => currentKeywords.has(normalizeCompanyTerm(term)));
  const hasWebsiteSuggestions = Boolean(websiteSuggestions && websiteSuggestionGroups.some(({ key }) => websiteSuggestions[key].length));
  const websiteAssistant = (
    <>
      <section className="company-ai-panel" aria-labelledby="company-ai-title">
        <div className="company-ai-heading"><div className="company-ai-mark"><Sparkles size={20} /></div><div><span className="company-eyebrow">Asistente IA para tu perfil</span><h2 id="company-ai-title">Enriquece tu perfil con tu sitio web</h2><p>Analizamos el contenido público y te proponemos productos, rubros y palabras clave relevantes para tu catálogo.</p></div></div>
        <div className="company-ai-action-row"><label className="company-site-input"><Globe2 size={17} /><span className="sr-only">URL del sitio web</span><input type="url" value={profile.sitioWeb} maxLength={500} disabled={!canEdit || loading} onChange={(event) => updateProfile('sitioWeb', event.target.value)} placeholder="https://www.tuempresa.cl" /></label><button type="button" className="company-primary-button" disabled={!canEditKeywords || websiteAnalysisLoading || loading || !profile.sitioWeb} onClick={() => void analyzeWebsite()}>{websiteAnalysisLoading ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={17} />}{websiteAnalysisLoading ? 'Analizando…' : 'Analizar sitio'}</button></div>
        <p className="company-ai-privacy"><Info size={14} />La IA te propondrá términos según el contenido de tu sitio. Tú los revisas y confirmas antes de agregar. Solo se envía a Groq el texto público extraído; no compartimos RUT ni datos de contacto.</p>
        {websiteAnalysisLoading && <p role="status" className="company-ai-status"><LoaderCircle size={15} className="spin" />Leyendo contenido público y preparando propuestas…</p>}
        {websiteAnalysisError && <p role="alert" className="company-inline-error">{websiteAnalysisError}</p>}
        {websiteAnalysisNotice && <div role="status" className="company-inline-success"><CheckCircle2 size={15} /><span>{websiteAnalysisNotice}</span>{websiteAnalysisNotice.startsWith('Selección confirmada') && canEdit && <button type="submit" className="company-save-suggestions" disabled={busy}>{busy ? 'Guardando…' : 'Guardar perfil'}</button>}</div>}
      </section>
      {canEditKeywords && <section className="company-saved-keywords" aria-labelledby="company-saved-keywords-title">
        <div className="company-saved-keywords-heading"><div><h2 id="company-saved-keywords-title">Palabras clave guardadas</h2><p>{profile.palabrasClave.length} término{profile.palabrasClave.length === 1 ? '' : 's'} persistido{profile.palabrasClave.length === 1 ? '' : 's'} para buscar oportunidades.</p></div><button type="button" className="company-suggestion-select-all" onClick={() => { setFocusKeywordEditor(true); setActiveTab('catalog'); }}>Editar palabras clave</button></div>
        {savedKeywordDraft.length ? <><div className="company-saved-keyword-list">{(showAllSavedKeywords ? savedKeywordDraft : savedKeywordDraft.slice(0, 12)).map((term) => <span className="company-saved-keyword" key={normalizeCompanyTerm(term)}><CheckCircle2 size={14} />{term}<small>Guardada</small></span>)}</div>{savedKeywordDraft.length > 12 && <button type="button" className="company-suggestion-more" onClick={() => setShowAllSavedKeywords((value) => !value)}>{showAllSavedKeywords ? 'Ver menos' : `Ver las ${savedKeywordDraft.length - 12} restantes`} <ChevronDown size={14} /></button>}</> : <p className="company-saved-keywords-empty">Aún no tienes palabras guardadas. Usa las sugerencias del sitio o agrégalas en el editor.</p>}
        <p className="company-saved-keywords-note">Esta es la lista que se usa en las búsquedas y permanece después de recargar. El origen de las palabras antiguas no quedó registrado.</p>
      </section>}
      {websiteSuggestions && <section className="company-suggestion-results" aria-labelledby="company-suggestions-title">
        <div className="company-suggestions-title"><div><h2 id="company-suggestions-title">Sugerencias de la IA</h2><p>Frases encontradas en el texto público de la fuente enlazada. No se infieren productos ni capacidades. {currentRubros.size}/70 rubros usados.</p></div><span>Propuestas para revisar</span></div>
        {hasWebsiteSuggestions ? websiteSuggestionGroups.filter(({ key }) => websiteSuggestions[key].length > 0).map(({ key, label, icon }) => {
          const canSelectGroup = key === 'products' ? canEdit || canEditKeywords : key === 'keywords' && canEditKeywords;
          const selectedGroupTerms = selectedWebsiteSuggestions[key];
          const allGroupTermsSelected = canSelectGroup && websiteSuggestions[key].length > 0
            && websiteSuggestions[key].every((term) => selectedGroupTerms.some((selected) => normalizeCompanyTerm(selected) === normalizeCompanyTerm(term)));
          const toggleAllGroupTerms = () => setSelectedWebsiteSuggestions((current) => {
            const suggestionKeys = new Set(websiteSuggestions[key].map(normalizeCompanyTerm));
            const nextTerms = allGroupTermsSelected
              ? current[key].filter((term) => !suggestionKeys.has(normalizeCompanyTerm(term)))
              : [...new Map([...current[key], ...websiteSuggestions[key]].map((term) => [normalizeCompanyTerm(term), term])).values()];
            return { ...current, [key]: nextTerms };
          });
          return <div className="company-suggestion-row" key={key}>
          <div className="company-suggestion-label"><div>{icon}</div><span><strong>{label}</strong><small>{websiteSuggestions[key].length} sugerencias · {selectedWebsiteSuggestions[key].length} seleccionadas</small></span></div>
          <div className="company-suggestion-content">{canSelectGroup && <div className="company-suggestion-group-actions"><button type="button" className="company-suggestion-select-all" aria-pressed={allGroupTermsSelected} onClick={toggleAllGroupTerms}>{allGroupTermsSelected ? 'Quitar selección' : 'Seleccionar todos'}</button>{!canEdit && canEditKeywords && key === 'products' && selectedWebsiteSuggestions.products.length > 0 && <button type="button" className="company-primary-button" disabled={keywordsBusy || busy} onClick={() => void confirmWebsiteSuggestions()}>{keywordsBusy ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />}Guardar como palabras clave</button>}</div>}{!canEdit && canEditKeywords && key === 'products' && <p className="company-suggestion-save-hint">Como Cliente, puedes guardar estos productos y servicios como palabras clave de búsqueda.</p>}<div className="company-chips">{(expandedWebsiteGroups[key] ? websiteSuggestions[key] : websiteSuggestions[key].slice(0, 6)).map((term) => {
            const selected = selectedWebsiteSuggestions[key].some((item) => normalizeCompanyTerm(item) === normalizeCompanyTerm(term));
            const alreadyAdded = key === 'keywords' || key === 'products' ? currentKeywords.has(normalizeCompanyTerm(term)) : key === 'industries' ? currentRubros.has(normalizeCompanyTerm(term)) : false;
            const atRubroLimit = key === 'industries' && !alreadyAdded && availableRubros === 0 && !selected;
            const canSelectSuggestion = key === 'keywords' ? canEditKeywords : key === 'products' ? canEdit || canEditKeywords : canEdit;
            return <button key={term} type="button" className={`company-chip${selected ? ' is-selected' : ''}`} aria-pressed={selected} disabled={!canSelectSuggestion || (alreadyAdded && key !== 'keywords') || atRubroLimit} onClick={() => toggleWebsiteSuggestion(key, term)}>{selected ? <CheckCircle2 size={14} /> : <span className="company-chip-check" />}{term}{alreadyAdded && <small>Ya está agregado</small>}</button>;
          })}</div>{websiteSuggestions[key].length > 6 && <button type="button" className="company-suggestion-more" aria-expanded={Boolean(expandedWebsiteGroups[key])} onClick={() => setExpandedWebsiteGroups((state) => ({ ...state, [key]: !state[key] }))}>{expandedWebsiteGroups[key] ? 'Ver menos' : `Ver ${websiteSuggestions[key].length - 6} más`} <ChevronDown size={14} /></button>}<p className="company-evidence-source">Evidencia: texto de <a href={profile.sitioWeb} target="_blank" rel="noreferrer">{websiteHost || 'sitio público analizado'}</a>. Revisa la fuente antes de confirmar.</p></div>
        </div>}) : <p className="company-no-suggestions">El sitio se pudo analizar, pero no devolvió términos con evidencia suficiente para proponer.</p>}
      </section>}
      {canEditKeywords && selectedWebsiteSuggestionCount > 0 && <div className={`company-selection-bar${selectedKeywordsAlreadySaved ? ' is-saved' : ''}`}><strong>{selectedWebsiteSuggestionCount} término{selectedWebsiteSuggestionCount === 1 ? '' : 's'} {selectedKeywordsAlreadySaved ? 'guardado' : 'seleccionado'}{selectedWebsiteSuggestionCount === 1 ? '' : 's'}</strong><div><button type="button" className="company-clear-selection" onClick={() => setSelectedWebsiteSuggestions({ products: [], industries: [], keywords: [] })}>{selectedKeywordsAlreadySaved ? 'Quitar resaltado' : 'Limpiar selección'}</button>{selectedKeywordsAlreadySaved ? <button type="button" className="company-primary-button is-confirmed" disabled><CheckCircle2 size={16} />Guardadas en el perfil</button> : <button type="button" className="company-primary-button" disabled={keywordsBusy || busy} onClick={() => void confirmWebsiteSuggestions()}>{keywordsBusy ? <LoaderCircle size={16} className="spin" /> : <Plus size={16} />}{canEdit ? 'Confirmar y agregar al borrador' : 'Guardar palabras clave'}</button>}</div><small>{selectedKeywordsAlreadySaved ? 'Quedaron guardadas en el perfil de esta empresa; puedes quitar el resaltado sin borrar las palabras.' : canEdit ? 'La selección queda como borrador hasta que guardes el perfil.' : selectedWebsiteSuggestions.products.length ? 'Los productos y servicios seleccionados se guardarán como palabras clave de búsqueda, sin crear fichas de catálogo.' : 'Se guardarán las palabras clave de esta empresa; el resto del perfil queda protegido.'}</small></div>}
      {showAndesSeedTerms && <section className="company-seed-panel" aria-labelledby="company-seed-title"><div className="company-suggestions-title"><div><h2 id="company-seed-title">Vocabulario semilla</h2><p>Frases proporcionadas por ti para explorar. No fueron detectadas ni verificadas en el sitio y no confirman que la empresa ofrezca esos productos.</p></div><span>Semillas del usuario</span></div>{companyWebsiteSeedFamilies.map((family) => {
        const savedKeywords = profileListValue(profileListDraft.palabrasClave);
        const groupSelection = getCompanySeedGroupSelection(family.terms, savedKeywords, [...selectedWebsiteSuggestions.keywords, ...savedKeywords]);
        const { terms: visibleTerms, selectable: selectableTerms, alreadyAdded, selectedCount } = groupSelection;
        const pendingTerms = selectableTerms.filter((term) => !currentKeywords.has(normalizeCompanyTerm(term)));
        const pendingSelectedCount = pendingTerms.filter((term) => selectedWebsiteSuggestions.keywords.some((selected) => normalizeCompanyTerm(selected) === normalizeCompanyTerm(term))).length;
        const allPendingSelected = pendingTerms.length > 0 && pendingSelectedCount === pendingTerms.length;
        const toggleAll = () => setSelectedWebsiteSuggestions((current) => ({
          ...current,
          keywords: toggleCompanySeedGroupSelection(current.keywords, pendingTerms, allPendingSelected),
        }));
        const expanded = Boolean(expandedSeedGroups[family.id]);
        const groupSummary = getCompanySeedGroupSummary(selectedCount, selectableTerms.length, alreadyAdded.length);
        const bulkActionLabel = pendingTerms.length === 0 ? 'Guardadas' : getCompanySeedBulkActionLabel(pendingSelectedCount, pendingTerms.length);
        const selectedKeys = new Set(selectedWebsiteSuggestions.keywords.map(normalizeCompanyTerm));
        return <div className="company-seed-family" key={family.id}><div className="company-seed-family-heading"><strong>{family.label}</strong><span>{groupSummary}</span><div className="company-seed-family-actions"><button type="button" className="company-seed-select-all" onClick={toggleAll} disabled={!canEditKeywords || pendingTerms.length === 0} aria-pressed={allPendingSelected}>{bulkActionLabel}</button></div></div><div className="company-chips">{(expanded ? visibleTerms : visibleTerms.slice(0, 6)).map((term) => {
          const alreadyAdded = currentKeywords.has(normalizeCompanyTerm(term));
          const selected = selectedKeys.has(normalizeCompanyTerm(term)) || alreadyAdded;
          return <button key={term} type="button" className={`company-chip${selected ? ' is-selected' : ''}`} aria-pressed={selected} disabled={!canEditKeywords || alreadyAdded} onClick={() => toggleWebsiteSuggestion('keywords', term)}>{selected ? <CheckCircle2 size={14} /> : <span className="company-chip-check" />}{term}{alreadyAdded && <small>Guardada</small>}</button>;
        })}</div>{visibleTerms.length > 6 && <button type="button" className="company-suggestion-more" aria-expanded={expanded} onClick={() => setExpandedSeedGroups((state) => ({ ...state, [family.id]: !state[family.id] }))}>{expanded ? 'Ver menos' : `Ver ${visibleTerms.length - 6} más`} <ChevronDown size={14} /></button>}</div>;
      })}<p className="company-seed-limits">Perfil actual: {currentKeywords.size} palabras clave, sin cuota por plan (máx. 100 caracteres cada una) · rubros {currentRubros.size}/70 ({availableRubros} disponibles) · productos sin cuota por plan, con ficha de hasta 255 caracteres.</p></section>}
      {pendingCatalogNames.length > 0 && <section className="company-card company-pending-products"><div><h2>Productos listos para completar</h2><p>La selección creó borradores locales. Completa cada ficha para guardarla en el catálogo.</p></div><div className="company-pending-list">{pendingCatalogNames.map((name) => <div key={name}><span>{name}</span><button type="button" onClick={() => { setActiveTab('catalog'); setProduct({ ...blankProduct, nombre: name }); setEditingId(null); setSuggestions(null); setShowProductForm(true); }}><Pencil size={14} /> Completar ficha</button><button type="button" aria-label={`Quitar ${name} de la lista pendiente`} onClick={() => setPendingCatalogNames((items) => items.filter((item) => item !== name))}><X size={15} /></button></div>)}</div></section>}
    </>
  );

  return (
    <div className="company-workspace space-y-6">
      {/* Top Heading */}
      <div className="company-page-heading">
        <div>
          <div className="company-eyebrow text-[11px] font-bold uppercase tracking-wider mb-1">
            Configuración Comercial
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#171A24] tracking-tight">
            Mi empresa
          </h1>
          <p className="text-sm text-[#5D6472] mt-1">
            Mantén al día el perfil comercial que Oportuna usa para encontrar oportunidades relevantes.
          </p>
        </div>
      </div>

      {/* Tab switchers */}
      <div className="company-tabs" role="tablist" aria-label="Secciones del perfil de empresa">
          <button role="tab" aria-selected={activeTab === 'company'} onClick={() => setActiveTab('company')}>
            <Building2 size={14} /> Datos de empresa
          </button>
          <button role="tab" aria-selected={activeTab === 'catalog'} onClick={() => setActiveTab('catalog')}>
            <Package size={14} /> Catálogo y palabras clave
          </button>
          <button role="tab" aria-selected={activeTab === 'coverage'} onClick={() => setActiveTab('coverage')}>
            <MapPin size={14} /> Cobertura y exclusiones
          </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')}>
            <X size={14} />
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-[#f0edff] border border-[#5636D9]/30 text-xs text-[#5636D9] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice('')}>
            <X size={14} />
          </button>
        </div>
      )}

      <div className="company-workspace-layout">
      <main className="company-workspace-main">
      {/* Datos base de la empresa */}
      {activeTab === 'company' && (
        <form onSubmit={saveProfile} className="space-y-6" role="tabpanel">
          {websiteAssistant}
      <details id="company-basic-details" className="company-basic-details" open={companyFieldsOpen} onToggle={(event) => setCompanyFieldsOpen(event.currentTarget.open)}>
          <summary><span><strong>Datos de empresa</strong><small>RUT, razón social, contacto y dirección</small></span><ChevronDown size={18} /></summary>
          <div className="bg-white rounded-xl border border-[#E1E4EA] p-6 shadow-sm space-y-5">
            <div className="border-b border-[#E1E4EA] pb-3">
              <h2 className="font-bold text-base text-[#171A24]">Datos Tributarios y Comerciales</h2>
              <p className="text-xs text-[#5D6472] mt-0.5">
                Información básica registrada para identificar a tu empresa ante Mercado Público.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label htmlFor="company-rut" className="block font-semibold text-[#5D6472] mb-1">RUT Empresa</label>
                <input
                  id="company-rut"
                  name="rut"
                  value={profile.rut}
                  disabled={!canEdit}
                  autoComplete="off"
                  inputMode="text"
                  spellCheck={false}
                  onChange={(e) => updateProfile('rut', e.target.value)}
                  onBlur={(e) => updateProfile('rut', formatRutForDisplay(e.target.value))}
                  aria-describedby={fieldErrors.rut ? 'company-rut-help rut-error' : 'company-rut-help'}
                  aria-invalid={Boolean(fieldErrors.rut)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] font-mono font-bold text-[#171A24] focus:outline-none focus:border-[#5636D9] disabled:bg-[#F5F6F8]"
                />
                <p id="company-rut-help" className="mt-1 text-[11px] text-[#8A92A6]">Se valida al guardar y se usa para identificar a la empresa.</p>
                {fieldError('rut')}
              </div>
              <div>
                <label htmlFor="company-name" className="block font-semibold text-[#5D6472] mb-1">Nombre Comercial <span className="text-red-600">*</span></label>
                <input
                  id="company-name" name="nombreComercial"
                  value={profile.nombreComercial}
                  required
                  minLength={2}
                  maxLength={255}
                  disabled={!canEdit}
                  onChange={(e) => updateProfile('nombreComercial', e.target.value)}
                  aria-describedby={fieldErrors.nombreComercial ? 'nombreComercial-error' : undefined}
                  aria-invalid={Boolean(fieldErrors.nombreComercial)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
                {fieldError('nombreComercial')}
              </div>
              <div>
                <label htmlFor="company-legal-name" className="block font-semibold text-[#5D6472] mb-1">Razón Social</label>
                <input
                  id="company-legal-name" name="razonSocial"
                  value={profile.razonSocial}
                  maxLength={255}
                  disabled={!canEdit}
                  onChange={(e) => updateProfile('razonSocial', e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
                {fieldError('razonSocial')}
              </div>
              <div>
                <label htmlFor="company-email" className="block font-semibold text-[#5D6472] mb-1">Email de Contacto</label>
                <input
                  id="company-email" name="emailContacto"
                  type="email"
                  value={profile.emailContacto}
                  disabled={!canEdit}
                  onChange={(e) => updateProfile('emailContacto', e.target.value)}
                  aria-describedby={fieldErrors.emailContacto ? 'emailContacto-help emailContacto-error' : 'emailContacto-help'}
                  aria-invalid={Boolean(fieldErrors.emailContacto)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
                <p id="emailContacto-help" className="mt-1 text-[11px] text-[#8A92A6]">Opcional.</p>
                {fieldError('emailContacto')}
              </div>
              <div>
                <label htmlFor="company-phone" className="block font-semibold text-[#5D6472] mb-1">Teléfono</label>
                <input
                  id="company-phone" name="telefono"
                  value={profile.telefono}
                  disabled={!canEdit}
                  onChange={(e) => updateProfile('telefono', e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
                {fieldError('telefono')}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-2">
              <div>
                <label htmlFor="company-address" className="block font-semibold text-[#5D6472] mb-1">Dirección</label>
                <input
                  id="company-address" name="direccion"
                  value={profile.direccion}
                  disabled={!canEdit}
                  onChange={(e) => updateProfile('direccion', e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
                {fieldError('direccion')}
              </div>
              <div>
                <label htmlFor="company-commune" className="block font-semibold text-[#5D6472] mb-1">Comuna</label>
                <input
                  id="company-commune" name="comuna"
                  value={profile.comuna}
                  disabled={!canEdit}
                  onChange={(e) => updateProfile('comuna', e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
                {fieldError('comuna')}
              </div>
              <div>
                <label htmlFor="company-region" className="block font-semibold text-[#5D6472] mb-1">Región Principal</label>
                <input
                  id="company-region" name="regionPrincipal"
                  value={profile.regionPrincipal}
                  disabled={!canEdit}
                  onChange={(e) => updateProfile('regionPrincipal', e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
                {fieldError('regionPrincipal')}
              </div>
            </div>

            <div className="space-y-4 pt-3 border-t border-[#E1E4EA]">
              <div>
                  <label htmlFor="company-description" className="block text-xs font-semibold text-[#5D6472] mb-1">
                  Descripción comercial y actividades
                </label>
                <textarea
                  id="company-description" name="descripcionComercial"
                  rows={3}
                  value={profile.descripcionComercial || profile.actividad}
                  disabled={!canEdit}
                  onChange={(e) => {
                    updateProfile('actividad', e.target.value);
                    updateProfile('descripcionComercial', e.target.value);
                  }}
                  placeholder="Qué ofrece tu empresa, experiencia previa y tipo de soluciones que comercializa..."
                  className="w-full p-3 rounded-xl border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
                {fieldError('descripcionComercial')}
              </div>

            </div>

            {canEdit && (
              <div className="pt-4 border-t border-[#E1E4EA] flex items-center justify-between">
                <span className="text-xs text-[#8A92A6]">
                  Los cambios se aplican al cálculo de coincidencia comercial.
                </span>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 px-5 bg-[#5636D9] hover:bg-[#4b2ec7] text-white text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors shadow-sm"
                >
                  {busy ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}
                  Guardar Perfil
                </button>
              </div>
            )}
          </div>
          </details>
        </form>
      )}

      {/* TAB 2: CATÁLOGO DE PRODUCTOS */}
      {activeTab === 'catalog' && (
        <div className="space-y-6">
          <div className="company-card company-keyword-management" role="tabpanel">
            <div className="company-card-heading"><div className="company-icon-box"><Tag size={18} /></div><div><h2>Catálogo y palabras clave</h2><p>Administra la lista exacta que Oportuna usará para buscar oportunidades. Las sugerencias son propuestas hasta que las guardes aquí.</p></div></div>
            {canEdit && <div className="company-field company-industries-editor"><label htmlFor="company-industries">Rubros comerciales <span>Uno por línea. Se guardan con el perfil comercial.</span></label><textarea id="company-industries" name="rubros" rows={4} value={profileListDraft.rubros} onChange={(e) => updateProfileListDraft('rubros', e.target.value)} aria-describedby={fieldErrors.rubros ? 'rubros-error' : undefined} />{fieldError('rubros')}</div>}
            {canEditKeywords && <section id="company-keyword-editor" className="company-keyword-editor" aria-labelledby="company-keyword-editor-title">
              <div className="company-keyword-editor-heading"><div><h3 id="company-keyword-editor-title">Palabras clave de búsqueda <span>{savedKeywordDraft.length}</span></h3><p>Agrega o quita términos. Se guardan en el perfil de esta empresa y seguirán marcados tras recargar.</p></div><span className={keywordDraftChanged ? 'company-keyword-draft-status is-pending' : 'company-keyword-draft-status'}>{keywordDraftChanged ? 'Cambios sin guardar' : 'Lista guardada'}</span></div>
              {savedKeywordDraft.length ? <div className="company-keyword-edit-list">{savedKeywordDraft.map((term) => <span className="company-keyword-edit-chip" key={normalizeCompanyTerm(term)}>{term}<button type="button" aria-label={`Quitar ${term}`} disabled={keywordsBusy} onClick={() => updateProfileListDraft('palabrasClave', profileListText(savedKeywordDraft.filter((item) => normalizeCompanyTerm(item) !== normalizeCompanyTerm(term))))}><X size={14} /></button></span>)}</div> : <p className="company-saved-keywords-empty">La lista está vacía. Agrega palabras para empezar a orientar la búsqueda.</p>}
              <form className="company-keyword-add-row" onSubmit={(event) => { event.preventDefault(); const term = newKeyword.trim(); if (!term || term.length > 100 || currentKeywords.has(normalizeCompanyTerm(term))) return; updateProfileListDraft('palabrasClave', profileListText([...savedKeywordDraft, term])); setNewKeyword(''); }}><input ref={keywordEditorRef} value={newKeyword} maxLength={100} onChange={(event) => setNewKeyword(event.target.value)} placeholder="Escribe un producto, servicio o especialidad" aria-label="Nueva palabra clave" /><button type="submit" className="company-secondary-button" disabled={!newKeyword.trim() || currentKeywords.has(normalizeCompanyTerm(newKeyword))}><Plus size={16} />Agregar</button></form>
              <p className="company-keyword-origin-note">Los términos que agregues aquí manualmente y los que selecciones de las sugerencias quedan en la misma lista de búsqueda. No se crean productos del catálogo.</p>
              {fieldError('palabrasClave')}
              <div className="company-form-footer"><span>{keywordDraftChanged ? 'Guarda para aplicar estos cambios a la empresa.' : 'Tus palabras están guardadas en el perfil de la empresa.'}</span><button type="button" className="company-primary-button" disabled={keywordsBusy || !keywordDraftChanged} onClick={() => void saveKeywords()}>{keywordsBusy ? <LoaderCircle size={16} className="spin" /> : keywordDraftChanged ? <Save size={16} /> : <CheckCircle2 size={16} />}{keywordsBusy ? 'Guardando…' : keywordDraftChanged ? 'Guardar cambios' : 'Todo guardado'}</button></div>
            </section>}
          </div>

          {/* Catalog Top Bar & Search */}
          <div className="bg-white rounded-xl border border-[#E1E4EA] p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={16} className="absolute left-3 top-3 text-[#8A92A6]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar producto o servicio en catálogo..."
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E1E4EA] text-xs text-[#171A24] focus:outline-none focus:border-[#5636D9]"
              />
            </div>

            {canEdit && (
              <button
                onClick={() => {
                  resetProduct();
                  setError('');
                  setNotice('');
                  setShowProductForm(true);
                }}
                className="h-10 px-4 bg-[#5636D9] hover:bg-[#4b2ec7] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-sm"
              >
                <Plus size={16} /> Agregar Producto / Servicio
              </button>
            )}
          </div>

          {/* New / Edit Product Form */}
          {showProductForm && canEdit && (
            <form
              onSubmit={saveProduct}
              className="bg-white rounded-xl border-2 border-[#5636D9]/30 p-6 shadow-md space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E1E4EA] pb-3">
                <h3 className="font-bold text-sm text-[#171A24] flex items-center gap-2">
                  <PackagePlus size={18} className="text-[#5636D9]" />
                  {editingId ? 'Editar producto o servicio' : 'Nuevo producto o servicio'}
                </h3>
                <button
                  type="button"
                  onClick={resetProduct}
                  className="text-xs text-[#5D6472] hover:text-[#171A24]"
                >
                  Cancelar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#5D6472] mb-1">Nombre del producto *</label>
                  <input
                    required
                    value={product.nombre}
                    onChange={(e) => setProductField('nombre', e.target.value)}
                    placeholder="Ej. Ventilador mecánico de transporte"
                    className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5D6472] mb-1">Categoría</label>
                  <input
                    value={product.categoria}
                    onChange={(e) => setProductField('categoria', e.target.value)}
                    placeholder="Ej. Equipamiento Médico y Hospitalario"
                    className="w-full h-10 px-3 rounded-lg border border-[#E1E4EA] text-sm text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-[#5D6472] mb-1">Descripción y usos comerciales</label>
                <textarea
                  rows={2}
                  value={product.descripcion}
                  onChange={(e) => setProductField('descripcion', e.target.value)}
                  placeholder="Especificaciones técnicas y ámbito de aplicación..."
                  className="w-full p-2.5 rounded-lg border border-[#E1E4EA] text-xs text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-[#5D6472] mb-1">
                  Palabras clave y términos equivalentes (uno por línea)
                </label>
                <textarea
                  rows={2}
                  value={product.palabrasClave.join('\n')}
                  onChange={(e) => setProductField('palabrasClave', listValue(e.target.value))}
                  placeholder="autoclave, esterilización, vapor..."
                  className="w-full p-2.5 rounded-lg border border-[#E1E4EA] text-xs text-[#171A24] focus:outline-none focus:border-[#5636D9]"
                />
              </div>

              {/* Suggestions with IA */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={suggesting}
                  onClick={() => void suggest()}
                  className="h-9 px-3 bg-[#f0edff] hover:bg-[#e4ddff] text-[#5636D9] text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors self-start"
                >
                  <Sparkles size={14} />
                  {suggesting ? 'Generando sugerencias…' : 'Sugerir términos con IA'}
                </button>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={resetProduct}
                    className="h-9 px-3 text-xs text-[#5D6472] hover:bg-gray-100 rounded-lg"
                  >
                    Descartar
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-9 px-4 bg-[#5636D9] hover:bg-[#4b2ec7] text-white text-xs font-semibold rounded-lg shadow-sm"
                  >
                    {editingId ? 'Actualizar Producto' : 'Guardar en Catálogo'}
                  </button>
                </div>
              </div>

              {suggestionError && (
                <p role="status" className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  No se pudieron sugerir términos con IA: {suggestionError} Puedes completar las palabras manualmente y guardar el producto igual.
                </p>
              )}

              {suggestions && (
                <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#E1E4EA] space-y-2 text-xs">
                  <span className="font-bold text-[#171A24] flex items-center gap-1">
                    <Sparkles size={13} className="text-[#5636D9]" />
                    Sugerencias generadas para revisar (haz clic para agregar):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      ...suggestions.directSynonyms,
                      ...suggestions.relatedTerms,
                      ...suggestions.applications,
                    ].map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => useSuggestion('sinonimos', [term])}
                        className="px-2 py-0.5 rounded-full bg-white border border-[#E1E4EA] hover:border-[#5636D9] text-[#5D6472] hover:text-[#5636D9] text-[11px]"
                      >
                        + {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </form>
          )}

          {/* Products List */}
          {loading ? (
            <div className="p-12 text-center text-sm text-[#5D6472] bg-white rounded-xl border border-[#E1E4EA]">
              <LoaderCircle size={24} className="spin mx-auto text-[#5636D9] mb-2" />
              Cargando catálogo de productos…
            </div>
          ) : products.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-xl border border-[#E1E4EA] space-y-3">
              <Package size={24} className="mx-auto text-[#8A92A6]" />
              <h3 className="font-bold text-base text-[#171A24]">El catálogo está vacío</h3>
              <p className="text-xs text-[#5D6472] max-w-sm mx-auto">
                Registra tus productos o servicios para que el motor de coincidencia pueda encontrar
                licitaciones afines.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {products.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-xl border border-[#E1E4EA] p-5 shadow-sm space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-sm text-[#171A24]">{item.nombre}</h4>
                        {item.categoria && (
                          <span className="text-[11px] text-[#5D6472] block mt-0.5">
                            {item.categoria}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          item.activo
                            ? 'bg-[#f0edff] text-[#5636D9]'
                            : 'bg-gray-100 text-[#5D6472]'
                        }`}
                      >
                        {item.activo ? 'Activo en Match' : 'Pausado'}
                      </span>
                    </div>

                    {item.descripcion && (
                      <p className="text-xs text-[#5D6472] line-clamp-2">{item.descripcion}</p>
                    )}

                    {/* Keywords pills */}
                    {item.palabrasClave?.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {item.palabrasClave.slice(0, 4).map((kw) => (
                          <span
                            key={kw}
                            className="text-[10px] px-2 py-0.5 rounded-md bg-[#F5F6F8] text-[#5D6472]"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {canEdit && (
                    <div className="pt-3 border-t border-[#E1E4EA] flex items-center justify-between text-xs">
                      <button
                        onClick={() => void toggleActive(item)}
                        className="text-xs text-[#5D6472] hover:text-[#171A24] font-medium"
                      >
                        {item.activo ? 'Pausar Match' : 'Activar Match'}
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => editProduct(item)}
                          className="p-1.5 rounded-lg text-[#5D6472] hover:bg-gray-100 hover:text-[#171A24]"
                          title="Editar producto"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => item.id && void deleteProduct(item.id)}
                          className="p-1.5 rounded-lg text-[#5D6472] hover:bg-red-50 hover:text-red-600"
                          title="Eliminar producto"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {activeTab === 'coverage' && <form onSubmit={saveCoverage} className="company-card space-y-5" role="tabpanel">
        <div className="company-card-heading"><div className="company-icon-box"><MapPin size={18} /></div><div><h2>Cobertura y exclusiones</h2><p>Indica dónde opera tu empresa y qué tipos de oportunidades no corresponden.</p></div></div>
        <div className="company-field-grid">
          <div className="company-field"><label htmlFor="company-regions">Regiones donde opera <span>Una por línea</span></label><textarea id="company-regions" name="regiones" rows={6} value={profileListDraft.regiones} disabled={!canEditCoverage || loading || coverageBusy || busy} onChange={(e) => updateProfileListDraft('regiones', e.target.value)} aria-describedby={fieldErrors.regiones ? 'regiones-error' : undefined} />{fieldError('regiones')}</div>
          <div className="company-field"><label htmlFor="company-excluded-terms">Términos excluidos <span>Una por línea</span></label><textarea id="company-excluded-terms" name="terminosExcluidos" rows={6} value={profileListDraft.terminosExcluidos} disabled={!canEditCoverage || loading || coverageBusy || busy} onChange={(e) => updateProfileListDraft('terminosExcluidos', e.target.value)} aria-describedby={fieldErrors.terminosExcluidos ? 'terminosExcluidos-error' : undefined} /><p className="company-field-hint">Las oportunidades que contengan estos términos podrán excluirse del match.</p>{fieldError('terminosExcluidos')}</div>
        </div>
        <div className="company-field-grid">
          <div className="company-field"><label htmlFor="company-target-organisms">Organismos objetivo <span>Una por línea</span></label><textarea id="company-target-organisms" rows={4} value={profileListDraft.organismosObjetivo} disabled={!canEditCoverage || loading || coverageBusy || busy} onChange={(event) => updateProfileListDraft('organismosObjetivo', event.target.value)} /><p className="company-field-hint">Ayuda a ordenar coincidencias por comprador; no modifica el puntaje de evidencia.</p></div>
          <fieldset className="company-field"><legend>Modalidades de compra</legend><div className="flex flex-wrap gap-2">{[['licitacion','Licitaciones'],['compra_agil','Compra Ágil'],['convenio_marco','Convenio Marco']].map(([id,label]) => <label key={id} className="inline-flex items-center gap-2 rounded-lg border border-[#E1E4EA] px-3 py-2 text-xs"><input type="checkbox" checked={profile.modalidades.includes(id)} disabled={!canEditCoverage || loading || coverageBusy || busy} onChange={(event) => updateProfile('modalidades', event.target.checked ? [...profile.modalidades,id] : profile.modalidades.filter(value => value!==id))} />{label}</label>)}</div><p className="company-field-hint">Las recomendaciones filtrarán por las modalidades que selecciones.</p></fieldset>
        </div>
        {canEditCoverage && <div className="company-form-footer"><span>La cobertura y las exclusiones afectan las recomendaciones de oportunidades.</span><button type="submit" className="company-primary-button" disabled={busy || coverageBusy || loading}>{busy || coverageBusy ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />} {busy || coverageBusy ? 'Guardando…' : 'Guardar cobertura'}</button></div>}
      </form>}
      </main>
      <aside className="company-profile-summary" aria-label="Resumen del perfil de empresa">
        <div className="company-summary-title"><div className="company-summary-icon"><Building2 size={20} /></div><div><h2>Resumen de tu perfil</h2><span>Así se mostrará tu empresa en las licitaciones.</span></div></div>
        <div className="company-summary-company"><strong>{profile.nombreComercial || 'Tu empresa'}</strong><span><Building2 size={13} /> RUT: {profile.rut || 'Sin informar'}</span><span><MapPin size={13} /> {[profile.comuna, profile.regionPrincipal].filter(Boolean).join(', ') || 'Ubicación sin informar'}</span></div>
        <div className="company-summary-block"><span><Tag size={15} /> Rubros principales</span><div className="company-summary-chips">{listValue(profileListDraft.rubros).length ? listValue(profileListDraft.rubros).slice(0, 5).map((industry) => <i key={industry}>{industry}</i>) : <small>Sin rubros configurados</small>}</div></div>
        <div className="company-summary-block"><span><MapPin size={15} /> Regiones de operación</span><div className="company-summary-chips">{listValue(profileListDraft.regiones).length ? listValue(profileListDraft.regiones).slice(0, 5).map((region) => <i key={region}>{region}</i>) : <small>Sin regiones configuradas</small>}</div></div>
        <button type="button" className="company-summary-link" onClick={() => { setActiveTab('company'); setCompanyFieldsOpen(true); window.setTimeout(() => document.getElementById('company-basic-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }}><Info size={15} /> Ver perfil completo <ArrowUpRight size={15} /></button>
        {loading && <div className="company-summary-footer"><LoaderCircle size={14} className="spin" /> Cargando el perfil…</div>}
      </aside>
      </div>
    </div>
  );
}

function MatchLoadingSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Buscando oportunidades relacionadas con tu empresa" className="match-loading-skeleton space-y-3 py-2">
      <span className="sr-only">Buscando oportunidades relacionadas con los productos y palabras clave de tu empresa…</span>
      <div className="flex items-center gap-2 text-xs font-medium text-[#5D6472]">
        <span className="inline-flex h-2 w-2 rounded-full bg-[#5636D9] animate-pulse" />
        Buscando oportunidades relacionadas con tu empresa…
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 animate-pulse">
        {['Coincidencias','Alta','Media','Próximos cierres'].map((label) => (
          <div key={label} className="rounded-lg border border-[#E1E4EA] bg-[#F8F9FB] p-3 space-y-2">
            <div className="h-3 w-20 rounded bg-[#E1E4EA]" />
            <div className="h-5 w-10 rounded bg-[#D9D3F8]" />
          </div>
        ))}
      </div>
      <div className="match-list-skeletons" aria-hidden="true">
        {[0, 1, 2].map((row) => <div key={row} className="match-list-skeleton-card animate-pulse">
          <div className="match-list-skeleton-top"><i/><i/><em/></div>
          <div className="match-list-skeleton-main">
            <div className="match-list-skeleton-identity"><b/><i/><i/></div>
            <div className="match-list-skeleton-facts"><i/><b/><i/><b/></div>
            <div className="match-list-skeleton-evidence"><i/><b/><b/></div>
            <div className="match-list-skeleton-action"><i/><i/></div>
          </div>
        </div>)}
      </div>
    </div>
  );
}

function santiagoDateParts(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(value);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

export function CompanyOpportunities({
  onConfigure,
  onOpenListing,
  onViewAll,
  actionLabel = 'Ver ficha',
  viewAllLabel = 'Ver oportunidades',
  board = false,
  summaryCards = false,
  onDataLoaded,
  csrfToken,
}: {
  onConfigure: () => void;
  onOpenListing?: (code: string) => void;
  onViewAll?: () => void;
  actionLabel?: string;
  viewAllLabel?: string;
  board?: boolean;
  summaryCards?: boolean;
  onDataLoaded?: (data: any) => void;
  csrfToken: string;
}) {
  const [data, setData] = useState<any>(null);
  const [visibleCount, setVisibleCount] = useState(board ? 30 : 6);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorReference, setErrorReference] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [dismissingCode, setDismissingCode] = useState('');
  const [trackingIds, setTrackingIds] = useState<Record<string, number>>({});
  const [trackingBusyCode, setTrackingBusyCode] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [actionNoticeIsError, setActionNoticeIsError] = useState(false);
  const [summaryView, setSummaryView] = useState<'list' | 'board'>('list');

  const dismissMatch = async (code: string) => {
    setDismissingCode(code);
    setActionNotice('');
    setActionNoticeIsError(false);
    setError('');
    try {
      await request('/api/company/matches/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: code }),
      }, csrfToken);
      setActionNotice(`Descartaste ${code}. Buscando la siguiente coincidencia para tu empresa…`);
      setReloadKey((key) => key + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo descartar esta coincidencia.');
    } finally {
      setDismissingCode('');
    }
  };

  const toggleTracking = async (code: string) => {
    const trackingId = trackingIds[code];
    setTrackingBusyCode(code);
    setActionNotice('');
    setActionNoticeIsError(false);
    try {
      if (trackingId) {
        await request(`/api/company/tracking/${trackingId}`, { method: 'DELETE' }, csrfToken);
        setTrackingIds((current) => { const next = { ...current }; delete next[code]; return next; });
        setActionNotice(`Quitaste ${code} de Seguimiento.`);
      } else {
        const saved = await request<{ id: number }>('/api/company/tracking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ codigo: code }),
        }, csrfToken);
        if (saved.id) setTrackingIds((current) => ({ ...current, [code]: saved.id }));
        setActionNotice(`Guardaste ${code} en Seguimiento.`);
      }
      window.dispatchEvent(new Event('oportuna:refresh-opportunities'));
    } catch (cause) {
      setActionNotice(cause instanceof Error ? cause.message : 'No se pudo actualizar Seguimiento.');
      setActionNoticeIsError(true);
    } finally {
      setTrackingBusyCode('');
    }
  };

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 45_000);
    setLoading(true);
    setError('');
    setErrorReference('');
    Promise.all([
      request<any>('/api/company/matches?view=board', { signal: controller.signal }),
      request<{ items: Array<{ id: number; codigo: string }> }>('/api/company/tracking', { signal: controller.signal }).catch(() => ({ items: [] })),
    ])
      .then(([val, tracked]) => {
        if (live) {
          setData(val);
          setTrackingIds(Object.fromEntries(tracked.items.map((entry) => [entry.codigo, entry.id])));
          onDataLoaded?.(val);
          setVisibleCount(board ? 30 : 6);
        }
      })
      .catch((e) => {
        if (!live) return;
        const message = e instanceof RequestError && e.diagnosticCode === 'INTERNAL'
          ? 'Se produjo un problema temporal al consultar las oportunidades.'
          : e instanceof Error ? e.message : 'No se pudieron cargar las oportunidades. Puedes volver a intentarlo.';
        setError(e?.name === 'AbortError'
          ? 'La búsqueda está tardando más de lo esperado. Puedes volver a intentarlo.'
          : message);
        if (e instanceof RequestError && e.requestId) {
          setErrorReference(e.requestId);
        }
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [board, onDataLoaded, reloadKey]);

  const lastSyncAt = data?.indexStatus?.lastSuccessfulSyncAt;
  const syncTimestamp = lastSyncAt ? new Date(lastSyncAt).getTime() : Number.NaN;
  const syncAgeHours = Number.isFinite(syncTimestamp) ? Math.max(0, Math.floor((Date.now() - syncTimestamp) / 3_600_000)) : null;
  const todaySantiago = santiagoDateParts(new Date());
  const lastSyncSantiago = Number.isFinite(syncTimestamp) ? santiagoDateParts(new Date(syncTimestamp)) : null;
  const dailySyncOverdue = todaySantiago.hour >= 8 && (!lastSyncSantiago || lastSyncSantiago.date !== todaySantiago.date || lastSyncSantiago.hour < 8);
  const visibleMatches = (data?.items ?? []).slice(0, visibleCount);
  const relevanceGroups = [
    { level: 'high', label: 'Alta relevancia', items: visibleMatches.filter((item: any) => item.level === 'high') },
    { level: 'medium', label: 'Media relevancia', items: visibleMatches.filter((item: any) => item.level === 'medium') },
    { level: 'exploratory', label: 'Exploratorias · evidencia parcial o indirecta', items: visibleMatches.filter((item: any) => item.level === 'exploratory') },
  ];

  return (
    <section className={`summary-matches-panel bg-white rounded-xl border border-[#E1E4EA] p-5 shadow-sm space-y-4${summaryCards ? ' is-summary-cards recommendation-command-center' : ''}${summaryCards && summaryView === 'list' ? ' is-list-view' : ''}`}>
      <div className={`recommendation-hero flex flex-col sm:flex-row sm:items-center justify-between gap-3${summaryCards ? '' : ' border-b border-[#E1E4EA] pb-3'}`}>
        <div className="min-w-0">
          {summaryCards && <span className="recommendation-eyebrow">OPORTUNIDADES PARA TU EMPRESA</span>}
          <div className="recommendation-title-row">
            <h3 className="font-bold text-sm text-[#171A24] flex items-center gap-2">
              <Sparkles size={16} className="text-[#5636D9]" />
              {summaryCards ? 'Oportunidades recomendadas hoy' : 'Mejores coincidencias para tu empresa'}
            </h3>
            <span className="recommendation-match-badge">Match personalizado</span>
          </div>
          <p className="recommendation-description">
            {summaryCards
              ? 'Encuentra procesos que conectan con tus productos y palabras clave. El puntaje refleja evidencia textual, no probabilidad de adjudicación.'
              : 'Leasy.cl cruza las licitaciones activas del índice local con tus productos y palabras clave comerciales. El puntaje de 0 a 100 mide evidencia textual; no predice una adjudicación.'}
          </p>
        </div>
        <div className="recommendation-header-actions flex items-center gap-4 shrink-0">
          <button onClick={onConfigure} className="recommendation-configure-link text-xs font-semibold text-[#5636D9] hover:underline self-start sm:self-auto">
            Configurar catálogo
          </button>
          {onViewAll && (
            <button onClick={onViewAll} className="recommendation-view-all text-xs font-semibold text-[#5636D9] hover:underline inline-flex items-center gap-1">
              {viewAllLabel} <Search size={13} />
            </button>
          )}
        </div>
      </div>

      {actionNotice && <p role={actionNoticeIsError ? 'alert' : 'status'} aria-live="polite" className={`match-action-notice${actionNoticeIsError ? ' is-error' : ''}`}>{actionNotice}</p>}
      {summaryCards && <div className="summary-recommended-toolbar" aria-live="polite">
        <span>{loading ? 'Cargando oportunidades…' : error ? 'No se pudo actualizar el contador' : data?.items?.length ? `Mostrando ${Math.min(visibleCount, data.items.length)} de ${data.total} oportunidades` : 'Sin oportunidades para mostrar'}</span>
        <div className="opportunity-view-toggle" role="group" aria-label="Vista de oportunidades recomendadas">
          <button type="button" aria-pressed={summaryView === 'board'} onClick={() => setSummaryView('board')}><LayoutDashboard size={16}/>Tablero</button>
          <button type="button" aria-pressed={summaryView === 'list'} onClick={() => setSummaryView('list')}><List size={16}/>Lista</button>
        </div>
      </div>}
      {loading ? (
        <MatchLoadingSkeleton />
      ) : error ? (
        <div role="alert" className="company-match-error">
          <div className="space-y-1">
            <p className="company-match-error-title">No pudimos cargar las coincidencias.</p>
            <p>{error} El resto de Leasy sigue disponible.</p>
            {errorReference && <p className="company-match-error-reference">Folio para soporte: {errorReference}</p>}
          </div>
          <button onClick={() => setReloadKey((key) => key + 1)} className="company-match-retry">Intentar de nuevo</button>
        </div>
      ) : !data?.configured ? (
        <div className="summary-match-empty py-8 text-center text-xs text-[#5D6472] space-y-2">
          <Sparkles size={20} className="mx-auto text-[#8A92A6]" />
          <p>Configura productos en tu catálogo para calcular coincidencias con oportunidades indexadas.</p>
          <button
            onClick={onConfigure}
            className="px-4 py-2 bg-[#5636D9] text-white rounded-lg text-xs font-semibold"
          >
            Registrar productos
          </button>
        </div>
      ) : (
        <>
          <div className={summaryCards ? 'recommendation-content-frame' : undefined}>
          <p className={`text-xs text-[#5D6472]${summaryCards ? ' recommendation-scope' : ''}`}>
            {data.matchingBasis === 'profile_keywords'
              ? `Coincidencia automática usando ${Number(data.profileKeywordCount || 0)} palabras clave guardadas en Mi empresa. Se evaluaron ${Number(data.candidatesEvaluated || 0).toLocaleString('es-CL')} licitaciones vigentes del índice local.`
              : `Coincidencia automática usando los productos activos de tu catálogo y el perfil comercial. Se evaluaron ${Number(data.candidatesEvaluated || 0).toLocaleString('es-CL')} licitaciones vigentes del índice local.`}
          </p>
          <div className={`recommendation-index-note${summaryCards ? ' is-prominent' : ''}`}>
            <span className="recommendation-index-number">{Number(data.indexStatus?.totalListings || 0).toLocaleString('es-CL')}</span>
            <span className="recommendation-index-copy">fichas en el índice local · {Number(data.indexStatus?.discardedListings || 0).toLocaleString('es-CL')} descartadas excluidas</span>
            <span className="recommendation-sync-copy">{lastSyncAt ? `Última actualización: ${new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago' }).format(new Date(lastSyncAt))}${syncAgeHours !== null ? ` · hace ${syncAgeHours} h` : ''}` : 'Sin actualización registrada'} · Se actualiza diariamente a las 08:00 (Chile).</span>
            <span className="recommendation-local-only">La búsqueda usa este índice; publicaciones posteriores aparecerán después de sincronizar.</span>
          </div>
          {dailySyncOverdue && <div role="status" className="company-sync-notice"><b>La actualización de hoy aún no aparece</b><span>La sincronización diaria puede estar pendiente o haber fallado. Revisa su estado en Configuración.</span></div>}
          {data.matchingBasis === 'profile_keywords' && Number(data.activeProductCount ?? 0) === 0 && <div className="recommendation-catalog-note"><div><b>Tu catálogo aún no tiene productos activos</b><span>Usamos las palabras clave de Mi empresa como respaldo. Para evitar coincidencias débiles, los términos de cada frase deben aparecer en la ficha, incluso si están repartidos entre título, descripción y partidas.</span></div><button type="button" onClick={onConfigure}>Completar catálogo <ArrowRight size={14}/></button></div>}
          <div className="summary-match-metrics grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2 text-xs">
            <div><span>Coincidencias</span><b>{Number(data.total || 0).toLocaleString('es-CL')}</b></div>
            <div><span>Alta</span><b>{Number(data.high || 0).toLocaleString('es-CL')}</b></div>
            <div><span>Media</span><b>{Number(data.medium || 0).toLocaleString('es-CL')}</b></div>
            <div><span>Exploratorias</span><b>{Number(data.exploratory || 0).toLocaleString('es-CL')}</b></div>
            <div><span>Cierran en 14 días</span><b>{Number(data.closingSoon || 0).toLocaleString('es-CL')}</b></div>
          </div>

          </div>
          {data.items?.length ? (
            <>
            {summaryCards && summaryView === 'board' ? <div className="summary-recommended-cards">
              {visibleMatches.map((item: any) => {
                const code = String(item.codigo_externo ?? '').toUpperCase();
                const modality = /(?:^|-)COT\d*$/.test(code) ? 'Compra Ágil'
                  : /(?:^|-)CM\d*$/.test(code) ? 'Convenio Marco'
                    : /(?:^|-)L(?:1|E|P|Q|R|S)\d*$/.test(code) ? 'Licitación Pública' : 'Modalidad no informada';
                const closing = item.fecha_cierre ? new Date(item.fecha_cierre) : null;
                const closingLabel = closing && Number.isFinite(closing.getTime())
                  ? new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(closing)
                  : 'Sin fecha informada';
                const amount = item.monto_estimado == null || item.monto_estimado === '' ? 'Monto no informado'
                  : new Intl.NumberFormat('es-CL', { style: 'currency', currency: item.moneda || 'CLP', maximumFractionDigits: 0 }).format(Number(item.monto_estimado));
                const score = Math.max(0, Math.min(100, Number(item.score || 0)));
                return <article className="summary-recommended-card" key={item.codigo_externo}>
                  <div className="summary-recommended-card-top"><span className="summary-modality-pill">{modality}</span><span className={`summary-match-level level-${item.level || 'exploratory'}`}>{item.level === 'high' ? 'Alta' : item.level === 'medium' ? 'Media' : 'Exploratoria'}</span></div>
                  <button type="button" className="summary-recommended-title" onClick={() => onOpenListing?.(item.codigo_externo)}>{item.nombre || 'Nombre no disponible'}</button>
                  <p className="summary-recommended-code">{item.codigo_externo}</p>
                  <p className="summary-recommended-buyer">{item.organismo || 'Organismo comprador no informado'}</p>
                  <div className="summary-recommended-facts"><span><small>CIERRE</small><b>{closingLabel}</b></span><span><small>MONTO ESTIMADO</small><b>{amount}</b></span></div>
                  <div className="summary-recommended-score"><div><span>Compatibilidad por evidencia</span><b>{score} pts</b></div><span className="summary-recommended-score-track"><i style={{ width: `${score}%` }} /></span></div>
                  {item.evidence?.length > 0 && <p className="summary-recommended-evidence">Coincide con {item.productName || 'tu perfil'}: “{item.evidence[0].text}”</p>}
                  <div className="summary-recommended-actions">
                    <button type="button" className="summary-recommended-follow" disabled={Boolean(dismissingCode)} onClick={() => void dismissMatch(item.codigo_externo)} title="Descartar esta coincidencia">{dismissingCode === item.codigo_externo ? 'Actualizando…' : 'Descartar'}</button>
                    <button type="button" className="summary-recommended-open" onClick={() => onOpenListing?.(item.codigo_externo)}>{actionLabel} <ArrowRight size={14}/></button>
                  </div>
                </article>;
              })}
            </div> : summaryCards ? <div className="summary-recommended-list">
              {relevanceGroups.map((group) => group.items.length > 0 && <section className="summary-recommended-list-group" key={group.level}>
                <div className="summary-recommended-list-group-heading"><b>{group.label}</b><span>{group.items.length}</span></div>
                <div className="summary-recommended-list-items">
                  {group.items.map((item: any) => {
                    const code = String(item.codigo_externo ?? '').toUpperCase();
                    const modality = /(?:^|-)COT\d*$/.test(code) ? 'Compra Ágil'
                      : /(?:^|-)CM\d*$/.test(code) ? 'Convenio Marco'
                        : /(?:^|-)L(?:1|E|P|Q|R|S)\d*$/.test(code) ? 'Licitación Pública' : 'Modalidad no informada';
                    const closing = item.fecha_cierre ? new Date(item.fecha_cierre) : null;
                    const closingLabel = closing && Number.isFinite(closing.getTime())
                      ? new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(closing)
                      : 'Fecha no publicada';
                    const amount = item.monto_estimado == null || item.monto_estimado === ''
                      ? item.monto_estado === 'not_public' ? 'No publicado por Mercado Público'
                        : item.monto_estado === 'source_missing' ? 'Sin monto en la ficha oficial'
                          : 'Monto no verificado'
                      : new Intl.NumberFormat('es-CL', { style: 'currency', currency: item.moneda || 'CLP', maximumFractionDigits: 0 }).format(Number(item.monto_estimado));
                    const publishedAt = item.fecha_publicacion ? new Date(item.fecha_publicacion) : null;
                    const publishedLabel = publishedAt && Number.isFinite(publishedAt.getTime())
                      ? new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Santiago' }).format(publishedAt)
                      : 'Fecha no disponible';
                    const rawRegion = String(item.region || '').trim();
                    const regionLabel = /^(?:regi[oó]n\s+)?metropolitana(?:\s+de)?\s+santiago$/i.test(rawRegion) ? 'RM Santiago' : rawRegion || 'Región no indicada';
                    const score = Number(item.score || 0);
                    return <article className="summary-recommended-list-card" key={item.codigo_externo}>
                      <div className="summary-recommended-list-card-top">
                        <span className="summary-modality-pill">{modality}</span>
                        <span className={`summary-match-level level-${item.level || 'exploratory'}`}>{item.level === 'high' ? 'Alta' : item.level === 'medium' ? 'Media' : 'Exploratoria'}</span>
                        <span className="summary-recommended-list-score">{score} pts</span>
                      </div>
                      <div className="summary-recommended-list-card-main">
                        <div className="summary-recommended-list-identity">
                          <button type="button" onClick={() => onOpenListing?.(item.codigo_externo)}>{item.nombre || 'Nombre no disponible'}</button>
                          <span className="summary-recommended-title-rule" aria-hidden="true" />
                          <code>{item.codigo_externo || 'Código no informado'}</code>
                          <p>{item.organismo || 'Comprador no incluido en los datos indexados'}</p>
                        </div>
                        <dl className="summary-recommended-list-facts">
                          <div><dt>Cierre</dt><dd>{closingLabel}</dd></div>
                          <div><dt>Monto estimado</dt><dd>{amount}</dd></div>
                          <div><dt>Región</dt><dd>{regionLabel}</dd></div>
                          <div><dt>Publicación</dt><dd>{publishedLabel}</dd></div>
                        </dl>
                        <div className="summary-recommended-list-evidence">
                          <span>Respaldo de coincidencia</span>
                          {item.evidence?.length > 0 ? <>
                            <p><b>{item.evidence[0].source}{item.productName ? ` · ${item.productName}` : ''}:</b> “{item.evidence[0].text}”</p>
                            {item.evidence.length > 1 && <details><summary>Ver respaldo completo ({item.evidence.length})</summary><ul className="summary-match-evidence" aria-label="Texto que respalda la coincidencia">{item.evidence.map((entry: any) => <li key={`${entry.source}-${entry.text}`}><b>{entry.source}:</b> “{entry.text}”</li>)}</ul></details>}
                          </> : <p>Respaldo textual no informado. Abre la ficha para revisar el detalle.</p>}
                        </div>
                        <div className="summary-recommended-list-actions">
                          {onOpenListing ? <button type="button" className="summary-match-action" onClick={() => onOpenListing(item.codigo_externo)} aria-label={`${actionLabel}: ${item.nombre || item.codigo_externo}`} title={actionLabel}><Search size={16} aria-hidden="true"/><span>{actionLabel}</span></button> : null}
                          <button type="button" className={`summary-match-save${trackingIds[item.codigo_externo] ? ' is-saved' : ''}`} disabled={trackingBusyCode === item.codigo_externo} onClick={() => void toggleTracking(item.codigo_externo)} aria-pressed={Boolean(trackingIds[item.codigo_externo])} aria-label={`${trackingIds[item.codigo_externo] ? 'Quitar de' : 'Guardar en'} Seguimiento: ${item.nombre || item.codigo_externo}`} title={trackingIds[item.codigo_externo] ? 'Quitar de Seguimiento' : 'Guardar en Seguimiento'}>{trackingBusyCode === item.codigo_externo ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true"/> : trackingIds[item.codigo_externo] ? <BookmarkCheck size={17} aria-hidden="true"/> : <Bookmark size={17} aria-hidden="true"/>}<span className="sr-only">{trackingIds[item.codigo_externo] ? 'Guardada en Seguimiento' : 'Guardar en Seguimiento'}</span></button>
                        </div>
                      </div>
                    </article>;
                  })}
                </div>
              </section>)}
            </div> : <div className="summary-matches-table-wrap">
              <table className="summary-matches-table">
                <thead><tr><th>Licitación y texto de respaldo</th><th>Comprador</th><th>Cierre</th><th>Monto estimado</th><th>Puntaje</th><th>Acción</th></tr></thead>
                {relevanceGroups.map((group) => group.items.length > 0 && <tbody key={group.level}>
                  <tr className="summary-match-group"><th scope="rowgroup" colSpan={6}>{group.label} <span>({group.items.length})</span></th></tr>
                  {group.items.map((item: any) => {
                    const closing = item.fecha_cierre ? new Date(item.fecha_cierre) : null;
                    const closingLabel = closing && Number.isFinite(closing.getTime())
                      ? new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(closing)
                      : 'No informado';
                    const amount = item.monto_estimado == null || item.monto_estimado === ''
                      ? 'No informado'
                      : new Intl.NumberFormat('es-CL', { style: 'currency', currency: item.moneda || 'CLP', maximumFractionDigits: 0 }).format(Number(item.monto_estimado));
                    return (
                      <tr key={item.codigo_externo} className="summary-match-data-row">
                        <td>
                          <b className="summary-match-title">{item.nombre || 'Nombre no disponible'}</b>
                          <small>{item.codigo_externo}{item.productName ? ` · Coincide con ${item.productName}` : ''}</small>
                          {item.evidence?.length > 0 && <details className="summary-match-evidence-disclosure"><summary>Ver respaldo completo ({item.evidence.length})</summary><ul className="summary-match-evidence" aria-label="Texto que respalda la coincidencia">{item.evidence.map((entry: any) => <li key={`${entry.source}-${entry.text}`}><b>{entry.source}:</b> “{entry.text}”</li>)}</ul></details>}
                        </td>
                        <td><span className="summary-match-buyer">{item.organismo || 'No informado'}</span></td>
                        <td className="summary-match-nowrap">{closingLabel}</td>
                        <td className="summary-match-amount">{amount}</td>
                        <td>
                          <span className="summary-match-score" title="Puntaje de evidencia textual; no es porcentaje ni probabilidad de adjudicación">{Number(item.score || 0)} pts</span>
                        </td>
                        <td>
                          <div className="summary-match-actions">
                            {onOpenListing ? (
                              <button
                                type="button"
                                className="summary-match-action"
                                onClick={() => onOpenListing(item.codigo_externo)}
                                aria-label={`${actionLabel}: ${item.nombre || item.codigo_externo}`}
                                title={actionLabel}
                              >
                                <Search size={16} aria-hidden="true" />
                                <span className="sr-only">{actionLabel}</span>
                              </button>
                            ) : null}
                            <button type="button" className={`summary-match-save${trackingIds[item.codigo_externo] ? ' is-saved' : ''}`} disabled={trackingBusyCode === item.codigo_externo} onClick={() => void toggleTracking(item.codigo_externo)} aria-pressed={Boolean(trackingIds[item.codigo_externo])} aria-label={`${trackingIds[item.codigo_externo] ? 'Quitar de' : 'Guardar en'} Seguimiento: ${item.nombre || item.codigo_externo}`} title={trackingIds[item.codigo_externo] ? 'Quitar de Seguimiento' : 'Guardar en Seguimiento'}>{trackingBusyCode === item.codigo_externo ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true"/> : trackingIds[item.codigo_externo] ? <BookmarkCheck size={17} aria-hidden="true"/> : <Bookmark size={17} aria-hidden="true"/>}<span className="sr-only">{trackingIds[item.codigo_externo] ? 'Guardada en Seguimiento' : 'Guardar en Seguimiento'}</span></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>)}
              </table>
            </div>}
            </>
          ) : (
            <div className="summary-match-empty py-8 text-center text-xs text-[#5D6472]">
              No se encontró evidencia suficiente en las {Number(data.candidatesEvaluated || 0).toLocaleString('es-CL')} licitaciones vigentes evaluadas del índice local. Esto no significa que no existan licitaciones nuevas en Mercado Público: Leasy no consulta el portal en tiempo real; revisa la fecha de última sincronización del índice local arriba.
            </div>
          )}
          {data.items?.length > 0 && <p className="text-xs text-[#5D6472]">{board ? 'Primero aparecen las coincidencias con evidencia más directa; las basadas en términos relacionados quedan al final. ' : ''}Mostrando {Math.min(visibleCount, data.items.length)} de {data.total} oportunidades.</p>}
          {data.items?.length > 0 && visibleCount < data.items.length && (
            <div className="flex justify-center pt-1">
              <button type="button" onClick={() => setVisibleCount((count) => Math.min(count + 10, data.items.length))} className="rounded-lg border border-[#DCD6FF] bg-white px-4 py-2 text-xs font-semibold text-[#5636D9] hover:bg-[#F7F5FF]">
                Cargar más ({data.items.length - visibleCount} restantes)
              </button>
            </div>
          )}
          {data.disclaimer && <p className="summary-match-disclaimer">{data.disclaimer}</p>}
        </>
      )}
    </section>
  );
}
