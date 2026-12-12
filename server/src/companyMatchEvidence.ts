import { canonicalCommercialWord } from './commercialMatching.js';

const genericTerms = new Set('servicio servicios equipo equipos equipamiento industrial industriales comercial comerciales producto productos articulo articulos suministro suministros compra compras adquisicion adquisiciones gestion integral general publico publica chile licitacion licitaciones'.split(' '));
const stopTerms = new Set('de del la el los las un una unos unas en y o por para con a al como sus que'.split(' '));

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-CL');

/** Requires literal evidence from a specific saved keyword, product, or rubric. */
export function directCompanyEvidence(profileTerms: string[], productTerms: string[], title: string, description: string, items: string[]) {
  const sources = [{ source: 'título', text: title }, { source: 'descripción oficial', text: description }, ...items.map(text => ({ source: 'partida', text }))];
  const candidates = [...new Set([...profileTerms, ...productTerms].map(value => value.trim()).filter(Boolean))];
  const matched: Array<{term:string;source:string}> = [];
  for (const candidate of candidates) {
    const normalized = normalize(candidate);
    const words = normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const specific = words.map(canonicalCommercialWord).filter(word => word.length >= 4 && !genericTerms.has(word) && !stopTerms.has(word));
    if (!specific.length) continue;
    // Match complete configured phrases where possible; single-word configured
    // terms are accepted only when they are specific and at least four letters.
    const phrase = ` ${normalized.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
    for (const field of sources) {
      const haystack = ` ${normalize(field.text).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean).map(canonicalCommercialWord).join(' ')} `;
      const canonicalPhrase = ` ${phrase.trim().split(' ').filter(Boolean).map(canonicalCommercialWord).join(' ')} `;
      if (haystack.includes(canonicalPhrase) || specific.some(word => haystack.includes(` ${word} `))) matched.push({term:candidate,source:field.source});
    }
  }
  return [...new Map(matched.map(item=>[`${item.term.toLocaleLowerCase('es-CL')}|${item.source}`,item])).values()];
}
