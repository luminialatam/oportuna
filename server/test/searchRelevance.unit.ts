import assert from 'node:assert/strict';
import { hasSearchTerm, scoreSearchEvidence } from '../src/searchRelevance.js';
import { removeGenericCommercialTerms } from '../src/commercialMatching.js';

const groups = (literal: string[]) => ({ literal, core: literal, synonyms: [], related: [], all: literal });
const score = (query: string, title: string, literal: string[], code = 'TEST-1') => scoreSearchEvidence({
  query, code, title, organization: '', description: '', itemNames: '', itemDescriptions: '', groups: groups(literal),
});

const pendon = score('pendones', 'SERVICIOS DE IMPRESIÓN DE PENDONES INFORMATIVOS', ['pendon']);
assert.equal(pendon.score, 100, 'Accent-insensitive exact title hit should remain fully relevant.');
assert.equal(pendon.level, 'high');
const typoPendon = score('pendones', 'COTIZACIÓN DE PENDOENS PUBLICITARIOS', ['pendon']);
assert.ok(typoPendon.titleHits.includes('pendon'), 'a single adjacent transposition remains searchable with explicit title evidence');
assert.equal(typoPendon.matchSources.includes('título'), true);
const accentVariant = score('impresion grafica', 'SERVICIO DE IMPRESIÓN GRÁFICA', ['impresion', 'grafica']);
assert.equal(accentVariant.titleHits.length, 2, 'accents normalize across all query terms');
const negatedReactivos = score('reactivos', 'ADQUISICIÓN DE INSUMOS NO REACTIVOS', ['reactivo']);
assert.equal(hasSearchTerm('ADQUISICIÓN DE INSUMOS NO REACTIVOS', 'reactivo'), false, 'a term immediately negated by “no” is not a direct match');
assert.deepEqual(negatedReactivos.titleHits, [], 'negated title text does not become positive evidence');
const positiveReactivos = score('reactivos', 'ADQUISICIÓN DE REACTIVOS CLÍNICOS', ['reactivo']);
assert.deepEqual(positiveReactivos.titleHits, ['reactivo'], 'a valid positive title match remains searchable');

const homogeneizadorTerms = removeGenericCommercialTerms(['homogeneizador', 'industrial', 'alimentario']);
assert.deepEqual(homogeneizadorTerms, ['homogeneizador'], 'industrial and alimentario are removed from mandatory evidence terms');
const homogeneizadorGroups = { literal: homogeneizadorTerms, core: homogeneizadorTerms, synonyms: [], related: [], all: homogeneizadorTerms };
const falseHomogeneizador = scoreSearchEvidence({
  query: 'homogeneizador industrial alimentario', code: '407-168-LP26',
  title: 'SERVICIO DE MANTENIMIENTO PREVENTIVO Y CORRECTIVO PARA EQUIPAMIENTO INDUSTRIAL CENTRAL ALIMENTACIÓN',
  organization: '', description: '', itemNames: '', itemDescriptions: '', groups: homogeneizadorGroups,
});
assert.equal(falseHomogeneizador.score, 0, 'sector-only title evidence cannot satisfy a homogeneizador search');
assert.deepEqual(falseHomogeneizador.titleHits, [], 'industrial and alimentación are not displayed as thematic title evidence');
const validHomogeneizador = scoreSearchEvidence({
  query: 'homogeneizador industrial alimentario', code: 'FOOD-EQUIP-1',
  title: 'Adquisición de homogeneizador industrial para alimentos',
  organization: '', description: '', itemNames: '', itemDescriptions: '', groups: homogeneizadorGroups,
});
assert.ok(validHomogeneizador.titleHits.includes('homogeneizador'), 'a direct product term in the official title remains searchable');
const weakOnlyHomogeneizador = scoreSearchEvidence({
  query: 'homogeneizador industrial alimentario', code: '407-168-LP26',
  title: 'EQUIPAMIENTO INDUSTRIAL CENTRAL ALIMENTACIÓN', organization: '', description: '', itemNames: '', itemDescriptions: '', groups: homogeneizadorGroups,
});
assert.equal(weakOnlyHomogeneizador.score, 0, 'industrial plus food-sector wording cannot substitute for the requested machine');

const pendonesGroups = { literal: ['pendon'], core: ['pendon'], synonyms: ['pendon', 'publicitario'], related: ['impresion', 'gran', 'formato'], all: ['pendon', 'publicitario', 'impresion', 'gran', 'formato'] };
assert.ok(pendonesGroups.core.includes('pendon'), 'a specific singular/plural product term remains in the required core');
const validPendonSynonym = scoreSearchEvidence({
  query: 'pendones', code: 'BANNER-1', title: '', organization: '', description: '',
  itemNames: 'Pendón roller de 100 x 200 cm', itemDescriptions: 'Impreso full color sobre soporte retractil', groups: pendonesGroups,
});
assert.ok(validPendonSynonym.itemNameHits.includes('pendon'), 'a verified indexed-item synonym remains visible evidence');

const aseoGroups = { literal: ['aseo', 'hospitalario'], core: ['aseo', 'hospitalario'], synonyms: ['limpieza'], related: ['higiene'], all: ['aseo', 'hospitalario', 'limpieza', 'higiene'] };
const validAseo = scoreSearchEvidence({
  query: 'aseo hospitalario', code: 'ASEO-HOSP-1', title: 'Servicio de aseo hospitalario', organization: '',
  description: '', itemNames: '', itemDescriptions: '', groups: aseoGroups,
});
assert.deepEqual(validAseo.titleHits, ['aseo', 'hospitalario'], 'valid aseo hospitalario title evidence remains searchable');

const molinoGroups = { literal: ['molino', 'coloidal'], core: ['molino', 'coloidal'], synonyms: ['molino industrial'], related: ['molienda'], all: ['molino', 'coloidal', 'molino industrial', 'molienda'] };
const unsupportedMolino = scoreSearchEvidence({
  query: 'molino coloidal', code: 'NO-MILL-1', title: 'Mejoramiento de plaza y áreas verdes', organization: '',
  description: '', itemNames: '', itemDescriptions: '', groups: molinoGroups,
});
assert.equal(unsupportedMolino.score, 0, 'molino coloidal remains absent when no official source contains mill evidence');
const pressGroups = { literal: ['prensa', 'aceite'], core: ['prensa', 'aceite'], synonyms: ['expeller'], related: ['extracción'], all: ['prensa', 'aceite', 'expeller', 'extraccion'] };
const unsupportedPress = scoreSearchEvidence({
  query: 'prensa de aceite', code: 'NO-PRESS-1', title: 'Retiro de residuos vegetales', organization: '',
  description: '', itemNames: '', itemDescriptions: '', groups: pressGroups,
});
assert.equal(unsupportedPress.score, 0, 'prensa de aceite remains absent when the only text is unrelated plant material');

const largeFormatTerms = removeGenericCommercialTerms(['impresion', 'gran', 'formato']);
assert.ok(largeFormatTerms.includes('impresion') && largeFormatTerms.includes('gran') && largeFormatTerms.includes('formato'), 'large-format query terms remain specific and available to the print-item evidence rule');

const partialGastronomic = score('equipamiento gastronómico', 'EQUIPAMIENTO MÉDICO DESTINADO A CENTROS DE SALUD', ['equipamiento', 'gastronomico']);
assert.ok(partialGastronomic.score < 75, 'A single generic term must not receive a high relevance score for a two-term query.');
assert.equal(partialGastronomic.level, 'exploratory', 'one hit in a multi-term query is exploratory, not a medium recommendation.');
assert.deepEqual(partialGastronomic.titleHits, ['equipamiento']);
assert.equal(partialGastronomic.phraseInTitle, false);

const placeNameMill = score('molino coloidal industrial', 'CONSTRUCCIÓN PLAZA LOS MOLINOS', ['molino', 'coloidal', 'industrial']);
assert.equal(placeNameMill.level, 'exploratory', 'a single «molino» token must not be a medium commercial recommendation for a three-term query.');

const equivalentEquipment = score('equipamiento gastronómico', 'MANTENCIÓN EQUIPOS GASTRONÓMICOS Y REFRIGERACIÓN', ['equipamiento', 'gastronomico']);
assert.ok(equivalentEquipment.score >= 85, 'Equipo(s) is a documented textual variant of equipamiento for ranking evidence.');
assert.equal(equivalentEquipment.level, 'high');

const fullLab = score('equipos de laboratorio', 'ADQUISICIÓN DE EQUIPOS PARA LABORATORIO', ['equipo', 'laboratorio']);
assert.equal(fullLab.level, 'high', 'A title containing all query concepts remains a strong match.');
assert.equal(fullLab.coverage, 1);
const labPurchase = score('equipos de laboratorio', 'ADQUISICIÓN MATERIALES EQUIPOS E INSTRUMENTOS DE LABORATORIO', ['equipo', 'laboratorio']);
assert.equal(labPurchase.score, 99, 'An acquisition title with all requested product terms outranks related service listings.');

const ambiguousMill = scoreSearchEvidence({
  query: 'molinos', code: 'PLACE-1', title: 'CONSTRUCCIÓN PLAZA LOS MOLINOS', organization: '', description: '', itemNames: '', itemDescriptions: '', groups: groups(['molino']), ambiguous: true,
});
assert.equal(ambiguousMill.score, 60, 'Ambiguous single-word place-name matches stay visible but are not presented as high commercial fit.');
assert.equal(ambiguousMill.level, 'medium');

const exactCode = score('TEST-1', 'Completely unrelated listing', ['test']);
assert.equal(exactCode.score, 100, 'Exact code lookup must take priority.');
assert.equal(exactCode.level, 'high');

console.log('smart search relevance: assertions passed');
