export type SearchEvidence = { source?: string; text?: string; matchedTerms?: string[] };

export function searchMatchLabel(value: unknown): string {
  const score = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(score) && score >= 0 && score <= 100 ? `${Math.round(score)} pts` : 'No disponible';
}

export function searchMatchEvidence(evidence: unknown): string {
  if (!Array.isArray(evidence)) return 'Evidencia no disponible';
  const first = (evidence as SearchEvidence[]).find((entry) => typeof entry?.source === 'string' && (entry.text || entry.matchedTerms?.length));
  if (!first) return 'Evidencia no disponible';
  const term = first.matchedTerms?.filter(Boolean).slice(0, 3).join(', ');
  return `${first.source}${term ? ` · ${term}` : ''}`;
}

export function searchAmountLabel(value: unknown, currency: string | null | undefined, amountStatus?: string | null): string {
  if (value == null || value === '') {
    if (amountStatus === 'not_public') return 'Monto no publicado';
    if (amountStatus === 'source_missing') return 'Monto no cargado';
    return 'Monto no informado';
  }
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 'Monto no informado';
  return new Intl.NumberFormat('es-CL', {
    style: 'currency', currency: currency || 'CLP', maximumFractionDigits: 0,
  }).format(amount);
}
