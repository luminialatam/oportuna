import assert from 'node:assert/strict';
import { scoreSearchEvidence } from '../src/searchRelevance.js';

const groups = (literal: string[]) => ({ literal, core: literal, synonyms: [], related: [], all: literal });
const score = (query: string, title: string, literal: string[], code = 'TEST-1') => scoreSearchEvidence({
  query, code, title, organization: '', description: '', itemNames: '', itemDescriptions: '', groups: groups(literal),
});

const pendon = score('pendones', 'SERVICIOS DE IMPRESIÓN DE PENDONES INFORMATIVOS', ['pendon']);
assert.equal(pendon.score, 100, 'Accent-insensitive exact title hit should remain fully relevant.');
assert.equal(pendon.level, 'high');

// Acceptance titles transcribed from the 20 Compra Ágil examples provided on 8 Dec.
// One item has only a generic title and must rely on indexed official item evidence.
const pendonNoticeTitles = [
  'Pendon roller 80x200 y pendon roller a4 full color',
  'Pendones y otros',
  'Adquisicion de pendones',
  'Adquisición de pendón roller de pvc',
  'Pendon / cgr n° 6020260039',
  'Se requiere adquisición de pendón y materiales de difusión',
  'Adquisición de pendones oficina regional de ProChile',
  'Adquisición de pendón roller para los centros de salud',
  'Adquisición de dos pendones',
  'Adquisición de material gráfico y difusión impresa: trípticos, pendones, afiches y flyers',
  'Adquisición de pendón tipo araña',
  'Diseño de carteles, pendón personalizado y manuales',
  'Adquisición de impresora multifuncional y pendón para salud respiratoria',
  'Adquisición pendones, panel araña, toldo y otros',
  'Adquisición de pendón araña y 5 toldos',
  'Adquisición de materiales quirúrgicos toldos y pendones para actividades',
  'Adquisición de pendones y panel araña',
  'Adquisición de pendones y material educativo para hospital',
  'Pendones de prevención de incendios forestales',
];
for (const title of pendonNoticeTitles) {
  const hit = scoreSearchEvidence({
    query: 'pendones', code: 'TEST-COT26', title, organization: '', description: '', itemNames: '', itemDescriptions: '',
    groups: { literal: ['pendon'], core: ['pendon'], synonyms: ['banner', 'lienzo'], related: ['pendon', 'panel', 'difusion', 'impresion'], all: ['pendon', 'banner', 'lienzo', 'panel', 'difusion', 'impresion'] },
  });
  assert.ok(hit.score >= 95, `Known notice title must be a direct pendón match: ${title}`);
}
const genericPrint = scoreSearchEvidence({
  query: 'pendones', code: 'TEST-PRINT', title: 'Cotizacion articulos de impresion', organization: '', description: '', itemNames: '', itemDescriptions: '',
  groups: { literal: ['pendon'], core: ['pendon'], synonyms: ['banner', 'lienzo'], related: [], all: ['pendon', 'banner', 'lienzo'] },
});
assert.equal(genericPrint.score, 0, 'Generic printing alone must not be treated as a pendón match.');
const printWithPendonItem = scoreSearchEvidence({
  query: 'pendones', code: 'TEST-PRINT-ITEM', title: 'Cotizacion articulos de impresion', organization: '', description: '', itemNames: 'Pendones publicitarios', itemDescriptions: '',
  groups: { literal: ['pendon'], core: ['pendon'], synonyms: ['banner', 'lienzo'], related: [], all: ['pendon', 'banner', 'lienzo'] },
});
assert.ok(printWithPendonItem.score >= 90, 'A generic title is a valid result when official item names confirm pendones.');

const descriptionOnly = scoreSearchEvidence({
  query: 'pendones', code: 'TEST-DESCRIPTION', title: 'Adquisición de material de difusión', organization: '', description: 'Se requieren pendones roller para actividades regionales', itemNames: '', itemDescriptions: '',
  groups: { literal: ['pendon'], core: ['pendon'], synonyms: ['banner', 'lienzo'], related: [], all: ['pendon', 'banner', 'lienzo'] },
});
assert.ok(descriptionOnly.score >= 80, 'Official descriptions must provide direct evidence when the title is generic.');
assert.ok(descriptionOnly.matchSources.includes('descripción oficial'));

const itemDescriptionOnly = scoreSearchEvidence({
  query: 'pendones', code: 'TEST-ITEM-DESCRIPTION', title: 'Adquisición de material gráfico', organization: '', description: '', itemNames: '', itemDescriptions: 'Pendón roller con impresión full color',
  groups: { literal: ['pendon'], core: ['pendon'], synonyms: ['banner', 'lienzo'], related: [], all: ['pendon', 'banner', 'lienzo'] },
});
assert.ok(itemDescriptionOnly.score >= 80, 'Official item details must provide direct evidence when the title is generic.');
assert.ok(itemDescriptionOnly.matchSources.includes('partidas indexadas'));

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

const exactCode = score('2773-490-COT26', 'Completely unrelated listing', ['pendon'], '2773-490-COT26');
assert.equal(exactCode.score, 100, 'Exact code lookup must take priority.');
assert.equal(exactCode.level, 'high');
const secondExactCode = score('2333-844-COT26', 'Completely unrelated listing', ['pendon'], '2333-844-COT26');
assert.equal(secondExactCode.exactCode, true, 'The second user-provided code remains available through exact lookup.');

console.log('smart search relevance: 6 assertions passed');
