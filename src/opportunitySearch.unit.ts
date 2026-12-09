import assert from 'node:assert/strict';
import { matchesOpportunitySearch } from './opportunitySearch.js';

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

console.log('opportunitySearch.unit: indexed evidence, accents, plural terms, and non-matches verified.');
