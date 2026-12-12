import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { matchesOpportunitySearch } from './opportunitySearch.js';
import { searchAmountLabel, searchMatchEvidence, searchMatchLabel } from './searchResultPresentation.js';

const here = new URL('.', import.meta.url);
const styles = readFileSync(fileURLToPath(new URL('./styles.css', here)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('./App.tsx', here)), 'utf8');

const item = {
  codigo_externo: '609-29-LE26',
  nombre: 'Impresiones institucionales',
  organismo: 'Municipalidad de prueba',
  evidence: [{ source: 'Partidas indexadas', text: 'Fabricación de pendones informativos para actividad pública.', matchedTerms: ['pendones'] }],
};

assert.equal(matchesOpportunitySearch(item, 'pendones'), true, 'search reaches the indexed line-item evidence');
assert.equal(matchesOpportunitySearch({ ...item, evidence: [{ source: 'Partidas indexadas', text: 'Fabricación de pendón informativo.' }] }, 'pendones'), true,
  'plural query matches the accent-insensitive singular item text');
assert.equal(matchesOpportunitySearch(item, 'informativos municipalidad'), true, 'multiword searches can use evidence and listing context');
assert.equal(matchesOpportunitySearch(item, 'letreros'), false, 'unrelated text does not match');
assert.equal(matchesOpportunitySearch(item, ''), true, 'an empty query keeps all loaded opportunities');

assert.equal(searchMatchLabel(83.4), '83 pts', 'a real score is rounded for display without implying probability');
assert.equal(searchMatchLabel(null), 'No disponible', 'missing scores are not fabricated');
assert.equal(searchMatchLabel(120), 'No disponible', 'out-of-range scores are rejected');
assert.equal(searchMatchEvidence([{ source: 'Título oficial', text: 'Compra de pendones', matchedTerms: ['pendones'] }]), 'Título oficial · pendones');
assert.equal(searchMatchEvidence([]), 'Evidencia no disponible');
assert.equal(searchAmountLabel(null, 'CLP', 'not_public'), 'Monto no publicado');
assert.equal(searchAmountLabel(null, 'CLP', 'source_missing'), 'Monto no cargado');
assert.equal(searchAmountLabel(null, 'CLP'), 'Monto no informado');

assert.match(app, /Number\(searchResults\.total \?\? 0\)[\s\S]*?searchResults\.items\?\.length/, 'summary uses API total and separately reports rendered page size');
assert.match(app, /searchResults\.coverage\.detailsMissing/, 'partial index disclosure uses the returned coverage value');
assert.doesNotMatch(app, /compatibility \?\? 50/, 'UI does not replace a missing backend score with a fabricated percentage');
assert.match(app, /Organismo no informado/);
assert.match(app, /searchAmountLabel\(item\.monto_estimado/);
assert.match(app, /search-results-cards-mobile/);
assert.match(app, /searchMatchEvidence\(item\.evidence\)/);
assert.match(app, /className="search-results-table\b/, 'wide-screen list keeps the main results table');
assert.match(app, /className="search-col-actions[^"]*"/, 'list markup keeps a dedicated actions cell');
assert.match(app, />\s*Guardar\s*<\/button>/, 'the save action remains available');
assert.match(app, />\s*Ver ficha\s*<\/button>/, 'the detail action remains available');
assert.match(styles, /@media\(max-width:1400px\)\{\.search-results-table-wrap\{display:none\}\.search-results-cards-mobile\{display:grid\}\}/, 'the app sidebar is accounted for so result actions remain visible at laptop widths');
assert.match(styles, /search-col-actions \.search-action-detail\{[^}]*background:#5636d9/);

console.log('opportunitySearch.unit: indexed search, real Match evidence, missing values, API count/coverage, source actions, and responsive presentation verified.');
