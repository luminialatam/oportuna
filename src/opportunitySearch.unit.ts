import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { matchesOpportunitySearch } from './opportunitySearch.js';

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

assert.match(app, /className="search-results-table\b/, 'the responsive layout targets the main-branch list table');
assert.match(app, /className="search-col-actions[^\"]*"/, 'the list markup keeps a dedicated actions cell');
assert.match(app, />\s*Guardar\s*<\/button>/, 'the existing save action remains available');
assert.match(app, />\s*Ver ficha\s*<\/button>/, 'the existing detail action remains available');
assert.match(styles, /@media\(max-width:1400px\)\{[\s\S]*?\.search-results-table tbody tr\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)[\s\S]*?\.search-col-actions\{grid-column:1\/-1/, 'laptop-width list rows reflow as cards with a full-width actions row');
assert.match(styles, /@media\(max-width:700px\)\{\.search-results-table tbody tr\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, 'mobile list cards use a two-column facts layout');

console.log('opportunitySearch.unit: indexed evidence, accents, plural terms, non-matches, and responsive main-branch list actions verified.');
