export const OPPORTUNITY_FEED_FILTERS = [
  { id: 'recommended', label: 'Recomendadas' },
  { id: 'unread', label: 'No leídas' },
  { id: 'discarded', label: 'Descartadas' },
] as const;

export const SEARCH_FILTER_OPTIONS = {
  matchLevels: [
    { value: '', label: 'Todos los niveles' },
    { value: 'high', label: 'Alta' },
    { value: 'medium', label: 'Media' },
    { value: 'exploratory', label: 'Exploratoria' },
  ],
  states: [
    { value: '', label: 'Todos los estados' },
    { value: '5', label: 'Publicada' },
    { value: '6', label: 'Cerrada' },
    { value: '8', label: 'Adjudicada' },
    { value: '7', label: 'Desierta' },
  ],
  modalities: [
    { value: '', label: 'Todos los tipos' },
    { value: 'public', label: 'Licitación pública' },
    { value: 'private', label: 'Licitación privada' },
    { value: 'agile', label: 'Compra Ágil' },
  ],
} as const;

export type OpportunityCardInput = {
  organismo?: string | null;
  fecha_cierre?: string | null;
  monto_estimado?: number | string | null;
  monto_estado?: string | null;
  moneda?: string | null;
};

export function opportunityAmountLabel(item: OpportunityCardInput) {
  if (item.monto_estado === 'not_public') return 'No publicado en la ficha oficial';
  if (item.monto_estado === 'source_missing') return 'Visible en la fuente, no cargado';
  if (item.monto_estado === 'unverified') return 'No cargado';
  if (item.monto_estimado == null || item.monto_estimado === '') return null;
  const amount = Number(item.monto_estimado);
  if (!Number.isFinite(amount)) return null;
  const currency = item.moneda?.trim().toUpperCase();
  if (!currency || !/^[A-Z]{3}$/.test(currency)) return `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(amount)} (moneda no informada)`;
  try { return new Intl.NumberFormat('es-CL', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount); }
  catch { return `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(amount)} (${currency})`; }
}

export function opportunityPrimaryFacts(item: OpportunityCardInput) {
  return {
    buyer: item.organismo?.trim() || 'Organismo comprador no informado',
    close: item.fecha_cierre || null,
    amount: opportunityAmountLabel(item),
  };
}
