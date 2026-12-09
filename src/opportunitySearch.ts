export type OpportunitySearchEntry = {
  codigo_externo: string;
  nombre?: string | null;
  organismo?: string | null;
  productName?: string | null;
  explanation?: string | null;
  matchReasons?: string[];
  matchedTerms?: string[];
  matchedCategories?: string[];
  matchedProfileTerms?: string[];
  evidence?: Array<{ source?: string; text?: string; matchedTerms?: string[] }>;
};

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-CL');
}

function termVariants(term: string) {
  const variants = [term];
  if (term.length > 4 && term.endsWith('es')) variants.push(term.slice(0, -2));
  else if (term.length > 3 && term.endsWith('s')) variants.push(term.slice(0, -1));
  return variants;
}

export function matchesOpportunitySearch(item: OpportunitySearchEntry, query: string) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;

  const evidenceText = (item.evidence ?? []).flatMap(entry => [entry.source, entry.text, ...(entry.matchedTerms ?? [])]);
  const searchableText = normalize([
    item.nombre,
    item.codigo_externo,
    item.organismo,
    item.productName,
    item.explanation,
    ...(item.matchReasons ?? []),
    ...(item.matchedTerms ?? []),
    ...(item.matchedCategories ?? []),
    ...(item.matchedProfileTerms ?? []),
    ...evidenceText,
  ].filter(Boolean).join(' '));

  return terms.every(term => termVariants(term).some(variant => searchableText.includes(variant)));
}
