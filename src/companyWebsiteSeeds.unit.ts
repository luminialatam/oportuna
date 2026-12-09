import assert from 'node:assert/strict';
import {
  companyWebsiteSeedFamilies,
  countUniqueCompanyTerms,
  getCompanySeedBulkActionLabel,
  getCompanySeedGroupSummary,
  getCompanySeedGroupSelection,
  mergeCompanyTerms,
  normalizeCompanyTerm,
  toggleCompanySeedGroupSelection,
} from './companyWebsiteSeeds.js';

const milling = companyWebsiteSeedFamilies.find(({ id }) => id === 'molienda');
assert.ok(milling);
assert.equal(milling.terms.length, 28, 'the milling group contains all 28 seed phrases');

const savedTwentySeven = milling.terms.slice(0, 27).map((term, index) => {
  const varied = index % 2 === 0 ? term.toLocaleUpperCase('es-CL') : term.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return `  ${varied.replace(/\s+/g, '   ')}  `;
});
const oneAvailable = getCompanySeedGroupSelection(milling.terms, savedTwentySeven, []);
assert.equal(oneAvailable.terms.length, 28);
assert.equal(oneAvailable.alreadyAdded.length, 27);
assert.equal(oneAvailable.selectable.length, 28, 'profile matches remain selectable as seeds');
assert.equal(oneAvailable.selectable[27], milling.terms[27]);
assert.equal(oneAvailable.selectedCount, 0);
assert.equal(oneAvailable.allSelected, false);
assert.equal(getCompanySeedBulkActionLabel(0, 28), 'Seleccionar todos');
assert.equal(getCompanySeedBulkActionLabel(1, 28), 'Seleccionar todos', 'a partial one-of-28 selection must still offer Seleccionar todos');
assert.equal(getCompanySeedGroupSummary(1, 28, 27), '1 de 28 seleccionados · 27 ya están en el perfil');
assert.equal(getCompanySeedGroupSummary(1, 13, 12), '1 de 13 seleccionados · 12 ya están en el perfil');

const selectedAllIncludingProfileMatches = toggleCompanySeedGroupSelection([], oneAvailable.selectable, false);
const selectedAllStats = getCompanySeedGroupSelection(milling.terms, savedTwentySeven, selectedAllIncludingProfileMatches);
assert.equal(selectedAllIncludingProfileMatches.length, 28, 'select all includes the 27 existing phrases and the one new phrase');
assert.equal(selectedAllStats.selectedCount, 28);
assert.equal(selectedAllStats.allSelected, true);
assert.equal(getCompanySeedBulkActionLabel(28, 28), 'Quitar selección');
assert.deepEqual(toggleCompanySeedGroupSelection(selectedAllIncludingProfileMatches, oneAvailable.selectable, true), [], 'remove selection clears the full group');
assert.equal(countUniqueCompanyTerms([selectedAllIncludingProfileMatches]), 28, 'the total counter matches the selected group count');
assert.equal(countUniqueCompanyTerms([['molino coloidal'], ['MOLINO COLOIDAL']]), 2, 'the total counts distinct selected actions across separate categories');
const confirmedGroup = mergeCompanyTerms(savedTwentySeven, selectedAllIncludingProfileMatches);
assert.equal(confirmedGroup.added, 1);
assert.equal(confirmedGroup.alreadyPresent, 27);
assert.equal(new Set(confirmedGroup.terms.map(normalizeCompanyTerm)).size, 28);

const selectedWithAiOverlap = toggleCompanySeedGroupSelection(['MOLINO   COLOIDAL'], milling.terms, false);
assert.equal(selectedWithAiOverlap.length, 28, 'select all merges an overlapping IA selection without duplication');
assert.equal(getCompanySeedGroupSelection(milling.terms, [], selectedWithAiOverlap).selectedCount, 28);

const partialPhraseOnly = getCompanySeedGroupSelection(['molino coloidal'], ['molino coloidal industrial'], []);
assert.equal(partialPhraseOnly.alreadyAdded.length, 0, 'a longer saved phrase does not mark a different complete phrase as existing');
assert.equal(partialPhraseOnly.selectable.length, 1);
const punctuationIsSignificant = normalizeCompanyTerm('molino-coloidal') !== normalizeCompanyTerm('molino coloidal');
assert.equal(punctuationIsSignificant, true, 'normalization only folds accents, case and whitespace');

const allAvailable = getCompanySeedGroupSelection(milling.terms, [], []);
assert.equal(allAvailable.selectable.length, 28, 'all terms remain available even when the UI initially folds after six');
const allSelected = toggleCompanySeedGroupSelection([], allAvailable.selectable, false);
assert.equal(allSelected.length, 28, 'bulk selection includes terms hidden behind Ver más');
assert.equal(getCompanySeedGroupSelection(milling.terms, [], allSelected).selectedCount, 28);
assert.equal(toggleCompanySeedGroupSelection(allSelected, allAvailable.selectable, true).length, 0);

const mergedDraft = mergeCompanyTerms(
  ['Molino coloidal'],
  ['MOLINO COLOIDAL', 'molino   coloidal', 'molino coloidal industrial', 'molino-coloidal'],
);
assert.equal(mergedDraft.added, 2, 'different complete phrases are added to the draft');
assert.equal(mergedDraft.alreadyPresent, 2, 'case/space variants of an exact phrase are reported as already present');
assert.deepEqual(mergedDraft.terms, ['Molino coloidal', 'molino coloidal industrial', 'molino-coloidal']);

console.log('PASS company website seed exact matching, counters, and bulk selection.');
