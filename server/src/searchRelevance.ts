export type SearchEvidenceGroups = {
  literal: string[];
  core: string[];
  synonyms: string[];
  related: string[];
  all: string[];
};

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function canonicalToken(value: string) {
  return value.length > 5 && value.endsWith('es') ? value.slice(0, -2) : value.length > 4 && value.endsWith('s') ? value.slice(0, -1) : value;
}

function oneEditAway(left: string, right: string) {
  if (left === right) return true;
  if (Math.abs(left.length - right.length) > 1 || Math.min(left.length, right.length) < 6) return false;
  if (left.length === right.length) {
    const differing = [...left].map((char,index)=>char===right[index]?-1:index).filter(index=>index>=0);
    if (differing.length === 1) return true;
    return differing.length === 2 && differing[1] === differing[0]+1
      && left[differing[0]] === right[differing[1]] && left[differing[1]] === right[differing[0]];
  }
  const shorter = left.length < right.length ? left : right;
  const longer = left.length < right.length ? right : left;
  let shortIndex=0,longIndex=0,skipped=false;
  while(shortIndex<shorter.length&&longIndex<longer.length){
    if(shorter[shortIndex]===longer[longIndex]){shortIndex++;longIndex++;continue;}
    if(skipped)return false;
    skipped=true;longIndex++;
  }
  return true;
}

export function hasSearchTerm(text: string, term: string): boolean {
  const normalizedTerms = normalize(term).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const textWords = normalize(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(canonicalToken);
  const equivalents = normalizedTerms.map(word=>word==='equipamiento'?['equipamiento','equipo']:[canonicalToken(word)]);
  if(!equivalents.length)return false;
  const isNegated = (start:number) => {
    const before = textWords.slice(Math.max(0,start-4),start);
    const phrase = before.join(' ');
    return /(?:^| )(?:no|sin|excepto|excluyendo|excluido|excluida|libre de)$/.test(phrase)
      || /(?:^| )no (?:se )?(?:requiere|requieren|incluye|incluyen|contempla|considera)$/.test(phrase)
      || /(?:^| )sin (?:requerir|la necesidad de)$/.test(phrase);
  };
  return textWords.some((_,start)=>!isNegated(start)&&equivalents.every((options,index)=>{
    const candidate=textWords[start+index];
    return candidate!=null&&options.some(option=>candidate===option||oneEditAway(candidate,option));
  }));
}

export function scoreSearchEvidence(input: {
  query: string;
  code: string;
  title: string;
  organization: string;
  description: string;
  itemNames: string;
  itemDescriptions: string;
  groups: SearchEvidenceGroups;
  ambiguous?: boolean;
}) {
  const { query, code, title, organization, description, itemNames, itemDescriptions, groups } = input;
  const exactCode = code.toUpperCase() === query.trim().toUpperCase();
  const normalizedQuery = normalize(query).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const normalizedTitle = normalize(title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const phraseInTitle = normalizedQuery.length > 2 && ` ${normalizedTitle} `.includes(` ${normalizedQuery} `) && hasSearchTerm(title, normalizedQuery);
  const literalTerms = groups.literal.length ? groups.literal : groups.core;
  const titleHits = literalTerms.filter(term => hasSearchTerm(title, term));
  const descriptionHits = literalTerms.filter(term => hasSearchTerm(description, term));
  const itemNameHits = literalTerms.filter(term => hasSearchTerm(itemNames, term));
  const itemDescriptionHits = literalTerms.filter(term => hasSearchTerm(itemDescriptions, term));
  const organizationHits = literalTerms.filter(term => hasSearchTerm(organization, term));
  const matchedLiteral = new Set([...titleHits, ...descriptionHits, ...itemNameHits, ...itemDescriptionHits, ...organizationHits]);
  const coverage = literalTerms.length ? matchedLiteral.size / literalTerms.length : 0;
  const exactItems = literalTerms.length > 0 && literalTerms.every(term => itemNameHits.includes(term));
  const exactDescription = literalTerms.length > 0 && literalTerms.every(term => descriptionHits.includes(term));
  const exactItemDescription = literalTerms.length > 0 && literalTerms.every(term => itemDescriptionHits.includes(term));
  const procurementIntent = /\b(adquisicion|compra|suministro)\b/u.test(normalize(title));
  const synonymHits = groups.synonyms.filter(term => hasSearchTerm(title, term) || hasSearchTerm(description, term) || hasSearchTerm(itemNames, term) || hasSearchTerm(itemDescriptions, term));
  const relatedHits = groups.related.filter(term => hasSearchTerm(title, term) || hasSearchTerm(description, term) || hasSearchTerm(itemNames, term) || hasSearchTerm(itemDescriptions, term));

  let score = 0;
  if (exactCode) score = 100;
  else if (phraseInTitle) score = 100;
  else if (literalTerms.length > 0 && literalTerms.every(term => titleHits.includes(term)) && procurementIntent) score = 99;
  else if (literalTerms.length > 0 && literalTerms.every(term => titleHits.includes(term))) score = 95;
  else if (exactItems) score = 94;
  else if (exactDescription) score = 88;
  else if (exactItemDescription) score = 84;
  else if (coverage > 0) {
    const strongestEvidence = titleHits.length ? 3 : itemNameHits.length ? 2 : descriptionHits.length || itemDescriptionHits.length ? 1 : 0;
    score = Math.round(20 + 65 * coverage + strongestEvidence * 2 + Math.min(6, synonymHits.length * 2) + Math.min(2, relatedHits.length));
  } else if (synonymHits.length) score = Math.min(55, 38 + synonymHits.length * 3);
  else if (relatedHits.length) score = Math.min(35, 22 + relatedHits.length * 2);

  const fullCoreCoverage = groups.core.length > 0 && groups.core.every(term => hasSearchTerm(title, term) || hasSearchTerm(itemNames, term) || hasSearchTerm(description, term) || hasSearchTerm(itemDescriptions, term));
  if (input.ambiguous && literalTerms.length === 1 && !exactCode) score = Math.min(score, 60);
  const level: 'high' | 'medium' | 'exploratory' = exactCode || (!input.ambiguous && (phraseInTitle || exactItems || exactDescription || exactItemDescription || (fullCoreCoverage && score >= 75)))
    ? 'high'
    : score >= 40 && (literalTerms.length <= 1 || matchedLiteral.size >= 2) ? 'medium' : 'exploratory';

  const matched = groups.all.filter(term => hasSearchTerm(title, term) || hasSearchTerm(organization, term) || hasSearchTerm(description, term) || hasSearchTerm(itemNames, term) || hasSearchTerm(itemDescriptions, term));
  const matchSources: string[] = [];
  if (exactCode) matchSources.push('código exacto');
  if (titleHits.length || groups.all.some(term => hasSearchTerm(title, term))) matchSources.push('título');
  if (organizationHits.length) matchSources.push('organismo comprador');
  if (descriptionHits.length || groups.all.some(term => hasSearchTerm(description, term))) matchSources.push('descripción oficial');
  if (itemNameHits.length || itemDescriptionHits.length || groups.all.some(term => hasSearchTerm(itemNames, term) || hasSearchTerm(itemDescriptions, term))) matchSources.push('partidas indexadas');
  return { score, level, exactCode, phraseInTitle, procurementIntent, titleHits, descriptionHits, itemNameHits, itemDescriptionHits, organizationHits, synonymHits, relatedHits, matched, matchSources, coverage };
}
