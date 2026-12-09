import assert from 'node:assert/strict';
import { rankEnrichmentCandidates, uniquePriorityCodes, type PreviewListingRow } from '../src/enrichmentPreview.js';

const now = new Date('2026-12-09T12:00:00Z').getTime();
const row = (code: string, title: string, overrides: Partial<PreviewListingRow> = {}): PreviewListingRow => ({
  code, title, organism: 'Organismo', closeAt: '2026-12-18T12:00:00Z', description: '', category: '', itemText: '', itemCount: 0, detailStatus: null, detailUpdatedAt: null, ...overrides,
});

const unrelatedSoon = row('SOON', 'Adquisición de insumos de oficina', { closeAt: '2026-12-10T12:00:00Z' });
const pendones = row('PENDON', 'Adquisición de materiales, toldos y pendones', { closeAt: '2026-12-20T12:00:00Z' });
const asphalt = row('ASPHALT', 'Suministro de emulsiones asfálticas', { closeAt: '2026-12-09T13:00:00Z' });
const foodMill = row('FOOD-MILL', 'Equipamiento para elaboración de alimentos', { category: 'Molino coloidal para alimentos' });
const byDescription = row('DESCRIPTION', 'Equipamiento productivo', { description: 'Adquisición de molino coloidal para procesamiento de alimentos.' });
const byItems = row('ITEMS', 'Equipamiento industrial', { itemText: 'Homogeneizador industrial para pasta de maní.' });
const profileOnly = row('PROFILE', 'Impresión textil corporativa para uniformes');
const catalog = [{ nombre: 'Artículos de oficina', activo: true }];

const result = rankEnrichmentCandidates(
  [unrelatedSoon, pendones, asphalt, foodMill, byDescription, byItems, profileOnly, pendones],
  catalog,
  [],
  now,
  10,
  ['impresión gran formato', 'molino coloidal'],
  ['molinos coloidales', 'molino para alimentos', 'impresión textil corporativa'],
);

assert.equal(result.eligibleCandidates, 5, 'duplicate input rows must not increase the candidate count');
const candidate = (code: string) => result.candidates.find(item => item.code === code)!;
assert.ok(candidate('PENDON').priorityEvidence.some(item => item.term === 'pendon' && item.source === 'título'));
assert.ok(candidate('PENDON').priorityEvidence.some(item => item.query === 'impresión gran formato' && item.kind === 'query'));
assert.ok(candidate('FOOD-MILL').priorityEvidence.some(item => item.source === 'categoría'));
assert.ok(candidate('DESCRIPTION').priorityEvidence.some(item => item.source === 'descripción oficial'));
assert.ok(candidate('ITEMS').priorityEvidence.some(item => item.source === 'partidas indexadas'));
assert.ok(result.candidates.some(candidate => candidate.code === 'PROFILE' && candidate.priorityEvidence.some(item => item.kind === 'profile')));
assert.ok(!result.candidates.some(candidate => candidate.code === 'SOON'), 'closing soon alone must never make an item eligible');
assert.ok(!result.candidates.some(candidate => candidate.code === 'ASPHALT'), 'asphalt emulsions must not match food machinery');

assert.deepEqual(uniquePriorityCodes(['A', ' B ']), ['A', 'B']);
assert.throws(() => uniquePriorityCodes(['A', ' A ']), /códigos repetidos/);

const excludedRows = rankEnrichmentCandidates([row('EXPIRED', 'Toldos y pendones', { closeAt: '2026-12-08T12:00:00Z' })], [], [], now, 10, ['impresión gran formato']);
assert.equal(excludedRows.eligibleCandidates, 0, 'expired tenders must remain excluded');
console.log('PASS enrichment priority: explicit queries and profile terms outrank close dates, evidence source is retained, false positives and duplicates are excluded.');
