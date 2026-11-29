export const companyWebsiteSeedFamilies = [
  {
    id: 'molienda',
    label: 'Molienda y molinos',
    terms: [
      'molino coloidal', 'molinos coloidales', 'molino para alimentos', 'molino industrial alimentario',
      'molino para pasta de maní', 'molino para mantequilla de maní', 'molino para frutos secos',
      'molino para pastas alimenticias', 'molino para salsas', 'homogeneizador de alimentos',
      'homogeneizador industrial alimentario', 'emulsionador industrial alimentario', 'equipo de emulsificación',
      'equipo de refinado alimentario', 'molino de pasta industrial', 'molino de harina', 'molino harinero',
      'molino para cereales', 'molino de granos', 'molino de trigo', 'molino para harina fina', 'molino de arroz',
      'molino de maíz', 'molino de avena', 'moledora de granos', 'molienda de cereales',
      'equipo de molienda alimentaria', 'molino pulverizador de alimentos',
    ],
  },
  {
    id: 'aceites',
    label: 'Extracción de aceites',
    terms: [
      'prensa de aceite', 'prensa de aceite en frío', 'extractor de aceite vegetal', 'extractora de aceite',
      'máquina extractora de aceite', 'prensa de semillas', 'prensadora de semillas oleaginosas',
      'equipo de extracción de aceite', 'prensa de aceite de oliva', 'prensa para aceite de sésamo',
      'prensa para aceite de girasol', 'prensa para aceite de linaza', 'prensa de aceite de frutos secos',
    ],
  },
  {
    id: 'vegetales',
    label: 'Corte y procesamiento de vegetales',
    terms: [
      'cortadora de vegetales', 'cortadora de verduras', 'cortadora industrial de verduras',
      'cortadora de hortalizas', 'procesadora de vegetales', 'procesadora de verduras',
      'picadora de verduras industrial', 'rebanadora de vegetales', 'cortadora de papas industrial',
      'equipo de corte de alimentos', 'máquina cortadora de alimentos',
    ],
  },
  {
    id: 'masas',
    label: 'Empanadas y masas',
    terms: [
      'máquina de empanadas', 'fábrica de empanadas', 'máquina formadora de masas rellenas',
      'equipo para elaboración de empanadas', 'línea de producción de empanadas',
      'maquinaria para elaboración de masas', 'máquina industrial de empanadas',
    ],
  },
  {
    id: 'jugos',
    label: 'Extracción de jugos',
    terms: [
      'prensa de jugos', 'prensa de frutas', 'prensa de jugos en frío', 'extractor de jugos industrial',
      'extractor de frutas industrial', 'máquina para jugos naturales', 'equipo de extracción de jugos',
      'prensadora de frutas', 'prensa hidráulica para jugos',
    ],
  },
  {
    id: 'chocolate',
    label: 'Chocolate y cacao',
    terms: [
      'mezcladora de chocolate', 'mezcladora industrial de chocolate', 'equipo para chocolatería',
      'máquina para chocolate', 'maquinaria de chocolatería', 'mezclador de cacao',
      'equipo de mezcla de chocolate', 'máquina de procesamiento de chocolate',
    ],
  },
  {
    id: 'envasado',
    label: 'Sellado y envasado',
    terms: [
      'selladora al vacío', 'máquina selladora al vacío', 'envasadora al vacío', 'selladora de alimentos',
      'máquina de envasado de alimentos', 'equipo de conservación de alimentos',
      'envasadora de alimentos industrial',
    ],
  },
  {
    id: 'electricos',
    label: 'Accesorios eléctricos',
    terms: [
      'convertidor de voltaje', 'transformador de voltaje para maquinaria', 'convertidor eléctrico industrial',
      'adaptador de voltaje industrial', 'convertidor 220v 380v', 'convertidor de voltaje trifásico',
    ],
  },
] as const;

export function normalizeCompanyTerm(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-CL').trim().replace(/\s+/g, ' ');
}

export type CompanySeedGroupSelection = {
  terms: string[];
  alreadyAdded: string[];
  selectable: string[];
  selectedCount: number;
  allSelected: boolean;
};

export function getCompanySeedBulkActionLabel(selectedCount: number, totalCount: number): 'Seleccionar todos' | 'Quitar selección' {
  return totalCount > 0 && selectedCount === totalCount ? 'Quitar selección' : 'Seleccionar todos';
}

export function getCompanySeedGroupSummary(selectedCount: number, totalCount: number, alreadyAddedCount: number): string {
  const selection = `${selectedCount} de ${totalCount} seleccionados`;
  return alreadyAddedCount ? `${selection} · ${alreadyAddedCount} ya están en el perfil` : selection;
}

export function getCompanySeedGroupSelection(
  terms: readonly string[],
  savedTerms: readonly string[],
  selectedTerms: readonly string[],
): CompanySeedGroupSelection {
  const uniqueTerms = [...new Map(terms.map((term) => [normalizeCompanyTerm(term), term])).values()];
  const savedKeys = new Set(savedTerms.map(normalizeCompanyTerm));
  const selectedKeys = new Set(selectedTerms.map(normalizeCompanyTerm));
  const alreadyAdded = uniqueTerms.filter((term) => savedKeys.has(normalizeCompanyTerm(term)));
  const selectedCount = uniqueTerms.filter((term) => selectedKeys.has(normalizeCompanyTerm(term))).length;
  return {
    terms: uniqueTerms,
    alreadyAdded,
    selectable: uniqueTerms,
    selectedCount,
    allSelected: uniqueTerms.length > 0 && selectedCount === uniqueTerms.length,
  };
}

export function toggleCompanySeedGroupSelection(
  current: readonly string[],
  available: readonly string[],
  removeSelection: boolean,
): string[] {
  const groupKeys = new Set(available.map(normalizeCompanyTerm));
  if (removeSelection) return current.filter((term) => !groupKeys.has(normalizeCompanyTerm(term)));
  const byKey = new Map(current.map((term) => [normalizeCompanyTerm(term), term]));
  for (const term of available) byKey.set(normalizeCompanyTerm(term), term);
  return [...byKey.values()];
}

export function mergeCompanyTerms(current: readonly string[], additions: readonly string[]): {
  terms: string[];
  added: number;
  alreadyPresent: number;
} {
  const byKey = new Map<string, string>();
  for (const term of current) {
    const key = normalizeCompanyTerm(term);
    if (key && !byKey.has(key)) byKey.set(key, term.trim());
  }
  let added = 0;
  let alreadyPresent = 0;
  for (const term of additions) {
    const key = normalizeCompanyTerm(term);
    if (!key) continue;
    if (byKey.has(key)) {
      alreadyPresent += 1;
      continue;
    }
    byKey.set(key, term.trim());
    added += 1;
  }
  return { terms: [...byKey.values()], added, alreadyPresent };
}

export function countUniqueCompanyTerms(groups: readonly (readonly string[])[]): number {
  return groups.reduce((total, terms) => total + new Set(terms.map(normalizeCompanyTerm).filter(Boolean)).size, 0);
}
