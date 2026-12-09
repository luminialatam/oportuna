import { canonicalCommercialWord, classifyCommercialIntent, commercialIntentMatchesOffer, commercialOfferTypeLabels, commercialTerms, findPromisingEnrichmentPhrase, hasCatalogDomainConflict, hasCommercialTerm, isKnownProductPlaceName, matchesCommercialExclusion, normalizeCommercialText, scoreCatalogMatch, type CommercialOfferType } from './commercialMatching.js';

export interface PreviewProduct {
  nombre: string;
  categoria?: string | null;
  descripcion?: string | null;
  palabrasClave?: string[];
  sinonimos?: string[];
  terminosRelacionados?: string[];
  aplicaciones?: string[];
  exclusiones?: string[];
  tiposComerciales?: CommercialOfferType[];
  activo?: boolean;
}

export interface PreviewListingRow {
  code: string;
  title: string;
  organism: string | null;
  amount?: string | number | null;
  currency?: string | null;
  closeAt: string | Date;
  description: string;
  category: string;
  itemText: string;
  itemCount: number;
  detailStatus: string | null;
  detailUpdatedAt: string | Date | null;
}

export interface EnrichmentCandidate {
  code: string;
  title: string;
  organism: string | null;
  closeAt: string | Date;
  score: number | null;
  level: 'high' | 'medium' | 'exploratory' | 'none';
  selectionType: 'commercial_evidence' | 'investigation';
  productName: string;
  contractingTypes: string[];
  matchedSources: string[];
  reason: string;
  currentCoverage: string;
  informationAvailable: string[];
  informationMissing: string[];
  priorityEvidence: PriorityEvidence[];
}

export interface PriorityEvidence {
  query: string;
  term: string;
  source: string;
  kind: 'query' | 'profile';
}

const priorityAliases: Record<string, string[]> = {
  'impresion gran formato': ['gran formato', 'pendon', 'gigantografia', 'lienzo publicitario', 'banner publicitario', 'impresion digital gran formato', 'senaletica publicitaria', 'grafica vehicular', 'vinilo adhesivo'],
  'molino coloidal': ['molino coloidal', 'homogeneizador', 'homogeneizadora', 'emulsionador', 'molino para alimentos', 'molino industrial alimentario', 'equipo de molienda de alimentos', 'molino para pasta de mani', 'molino para mantequilla de mani'],
};

const normalizedPhrase = (value: string) => normalizeCommercialText(value).split(' ').map(canonicalCommercialWord).join(' ');

function includesPhrase(text: string, phrase: string) {
  const normalizedText = ` ${normalizedPhrase(text)} `;
  const normalizedTerm = normalizedPhrase(phrase);
  return normalizedTerm.length > 0 && normalizedText.includes(` ${normalizedTerm} `);
}

function priorityEvidenceForRow(row: PreviewListingRow, priorityQueries: string[], profileKeywords: string[]): PriorityEvidence[] {
  const sources: Array<[string, string]> = [
    ['título', row.title],
    ['descripción oficial', row.description],
    ['categoría', row.category],
    ['partidas indexadas', row.itemText],
  ];
  const matches: PriorityEvidence[] = [];
  for (const query of priorityQueries) {
    const normalizedQuery = normalizedPhrase(query);
    if (!normalizedQuery) continue;
    const aliases = priorityAliases[normalizedQuery] ?? [];
    for (const [source, text] of sources) {
      const term = [query, ...aliases].find(candidate => includesPhrase(text, candidate));
      if (term) matches.push({ query, term, source, kind: 'query' });
    }
  }
  for (const keyword of profileKeywords) {
    const normalized = normalizedPhrase(keyword);
    const significantTokens = normalized.split(' ').filter(token => token.length >= 3);
    if (significantTokens.length < 2 && (significantTokens[0]?.length ?? 0) < 8) continue;
    for (const [source, text] of sources) {
      if (includesPhrase(text, keyword)) matches.push({ query: keyword, term: keyword, source, kind: 'profile' });
    }
  }
  const seen = new Set<string>();
  return matches.filter(match => {
    const key = `${match.kind}:${normalizedPhrase(match.query)}:${normalizedPhrase(match.term)}:${match.source}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const toTime = (value: string | Date | null | undefined) => {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};

export function rankEnrichmentCandidates(
  rows: PreviewListingRow[],
  products: PreviewProduct[],
  profileExclusions: string[] = [],
  now = Date.now(),
  limit = 10,
  priorityQueries: string[] = [],
  profileKeywords: string[] = [],
): { eligibleCandidates: number; candidates: EnrichmentCandidate[] } {
  const catalog = products.filter(product => product.activo !== false);
  const ranked: Array<EnrichmentCandidate & { daysToClose: number; priorityRank: number }> = [];
  const uniqueRows = [...new Map(rows.filter(row => row.code).map(row => [row.code, row])).values()];

  for (const row of uniqueRows) {
    const closesAt = toTime(row.closeAt);
    if (!row.code || !row.title || closesAt === null || closesAt < now || closesAt > now + 30 * 86_400_000) continue;
    if (row.itemCount > 0 || row.detailStatus === 'completed' || row.detailStatus === 'empty') continue;
    const evidenceText = `${row.title} ${row.description} ${row.category} ${row.itemText}`;
    if (profileExclusions.some(term => matchesCommercialExclusion(evidenceText, term))) continue;

    const priorityEvidence = priorityEvidenceForRow(row, priorityQueries, profileKeywords);
    if ((priorityQueries.length > 0 || profileKeywords.length > 0) && priorityEvidence.length === 0) continue;
    const intent = classifyCommercialIntent(row.title, row.description, row.itemText);
    let best: { score: number | null; level: EnrichmentCandidate['level']; matchedSources: string[]; productName: string; selectionType: EnrichmentCandidate['selectionType']; evidencePhrase: string; contractingTypes: string[] } | null = null;
    for (const product of catalog) {
      if ((product.exclusiones ?? []).some(term => matchesCommercialExclusion(evidenceText, term))) continue;
      const productTerms = [product.nombre, product.categoria, product.descripcion, ...(product.palabrasClave ?? []), ...(product.sinonimos ?? []), ...(product.terminosRelacionados ?? [])].filter(Boolean).join(' ');
      if (isKnownProductPlaceName(evidenceText, productTerms)) continue;
      if (hasCatalogDomainConflict(productTerms, evidenceText)) continue;
      if (commercialIntentMatchesOffer(intent, product.tiposComerciales ?? []) === false) continue;
      const match = scoreCatalogMatch(product, row.title, row.description, row.itemText);
      const evidencePhrase = findPromisingEnrichmentPhrase(match, product, row.title, row.description, row.itemText);
      if (!evidencePhrase) continue;
      const unresolvedTypedOffer = Boolean(product.tiposComerciales?.length && !intent.length);
      const effectiveLevel = unresolvedTypedOffer ? 'exploratory' as const : (match?.level ?? 'none');
      const selectionType = !match || effectiveLevel === 'exploratory' ? 'investigation' : 'commercial_evidence';
      if (selectionType === 'investigation' && !evidencePhrase) continue;
      const level = effectiveLevel;
      const score = match?.score ?? null;
      const phraseTerms = evidencePhrase ? commercialTerms(evidencePhrase, true) : [];
      const supportsPhrase = (source: string) => phraseTerms.length >= 2 && phraseTerms.filter(term => hasCommercialTerm(source, term)).length >= 2;
      const matchedSources = match?.matchedSources.length ? match.matchedSources : [
        ...(supportsPhrase(row.title) ? ['título'] : []),
        ...(supportsPhrase(row.description) ? ['descripción oficial'] : []),
        ...(supportsPhrase(row.itemText) ? ['partidas indexadas'] : []),
      ];
      const levelRank = (value: string) => value === 'high' ? 3 : value === 'medium' ? 2 : value === 'exploratory' ? 1 : 0;
      if (!best || levelRank(level) > levelRank(best.level) || (level === best.level && (score ?? -1) > (best.score ?? -1))) {
        best = { score, level, matchedSources, productName: product.nombre, selectionType, evidencePhrase: evidencePhrase ?? product.nombre, contractingTypes: [...new Set(intent.map(item => commercialOfferTypeLabels[item.type]))] };
      }
    }
    if (!best && !priorityEvidence.length) continue;

    const daysToClose = Math.max(0, Math.ceil((closesAt - now) / 86_400_000));
    const level = best?.level ?? 'exploratory';
    const selectionType = best?.selectionType ?? 'investigation';
    const matchedSources = [...new Set([...(best?.matchedSources ?? []), ...priorityEvidence.map(item => item.source)])];
    const priorityRank = priorityEvidence.some(item => item.kind === 'query') ? (priorityEvidence.some(item => normalizedPhrase(item.query) === normalizedPhrase(item.term)) ? 3 : 2) : priorityEvidence.length ? 1 : 0;
    const priorityReason = priorityEvidence.map(item => `«${item.query}» ↔ «${item.term}» en ${item.source}`).join('; ');
    const currentCoverage = row.itemCount > 0
      ? `${row.itemCount} partidas indexadas${row.detailUpdatedAt ? ` · consultada ${new Intl.DateTimeFormat('es-CL').format(new Date(row.detailUpdatedAt))}` : ''}`
      : row.detailStatus === 'empty'
        ? 'Ficha consultada · sin partidas'
        : row.detailStatus === 'failed'
          ? 'Consulta anterior fallida · reintentable'
          : 'Sin partidas indexadas';
    const informationAvailable = ['Título', 'Estado: publicada', ...(row.organism ? ['Organismo comprador'] : []), ...(row.description.trim() ? ['Descripción oficial'] : []), ...(row.closeAt ? ['Fecha de cierre'] : []), ...(row.amount != null ? [`Monto (${row.currency || 'moneda no informada'})`] : [])];
    const informationMissing = [
      ...(!row.description.trim() ? ['Descripción oficial'] : []),
      'Partidas y cantidades oficiales',
      ...(!row.organism ? ['Organismo comprador'] : []),
      ...(row.amount == null ? ['Monto estimado'] : []),
      'Bases, especificaciones y documentos adjuntos por revisar en la ficha oficial',
    ];
    ranked.push({
      code: row.code,
      title: row.title,
      organism: row.organism,
      closeAt: row.closeAt,
      score: best?.score ?? (priorityRank ? 60 + priorityRank * 10 : null),
      level,
      productName: best?.productName ?? priorityEvidence[0]?.query ?? 'palabra clave del perfil',
      contractingTypes: best?.contractingTypes ?? [],
      matchedSources,
      selectionType,
      reason: priorityEvidence.length
        ? `Evidencia prioritaria: ${priorityReason}. ${best ? `Coincidencia de catálogo ${best.level} con «${best.productName}». ` : ''}Cierra en ${daysToClose} día(s).`
        : selectionType === 'investigation'
          ? `Evidencia prometedora pero incompleta («${best?.evidencePhrase}») para «${best?.productName}» en ${matchedSources.join(', ')}. Se selecciona solo para revisar la ficha; el Match sigue exploratorio. Cierra en ${daysToClose} día(s).`
          : `Evidencia ${level} con «${best?.productName}» en ${matchedSources.join(', ') || 'título o descripción'}. El detalle se solicita para revisar especificaciones; el Match no se eleva. Cierra en ${daysToClose} día(s).`,
      currentCoverage,
      informationAvailable,
      informationMissing,
      priorityEvidence,
      daysToClose,
      priorityRank,
    });
  }

  const levelRank = (level: string) => level === 'high' ? 3 : level === 'medium' ? 2 : level === 'exploratory' ? 1 : 0;
  ranked.sort((a, b) => b.priorityRank - a.priorityRank || levelRank(b.level) - levelRank(a.level) || (b.score ?? -1) - (a.score ?? -1) || a.daysToClose - b.daysToClose || a.code.localeCompare(b.code));
  const safeLimit = Math.max(1, Math.min(10, Math.trunc(limit) || 10));
  return {
    eligibleCandidates: ranked.length,
    candidates: ranked.slice(0, safeLimit).map(({ daysToClose: _days, priorityRank: _priorityRank, ...candidate }) => candidate),
  };
}

export function uniquePriorityCodes(codes: string[]) {
  const cleaned = codes.map(code => code.trim());
  if (new Set(cleaned).size !== cleaned.length) throw new Error('La selección contiene códigos repetidos.');
  return cleaned;
}
