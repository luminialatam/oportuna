import assert from 'node:assert/strict';
import { activeSearchCoverage } from '../src/searchAvailability.js';
const result = await activeSearchCoverage({
  query: async (sql: string) => {
    assert.match(sql, /WHERE l.codigo_estado=5/);
    assert.match(sql, /LEFT JOIN licitacion_enrichment/);
    return [[{ activeListings: 100, detailsCurrent: 25, withItems: 20, pending: 60, failed: 5, lastListingSync: new Date() }]];
  },
});
assert.equal(result.detailsMissing, 75);
assert.equal(result.detailCoveragePercent, 25);
assert.equal(result.itemCoveragePercent, 20);
assert.equal(result.listingSyncStale, false);
const empty = await activeSearchCoverage({ query: async () => [[{ activeListings: 0 }]] });
assert.equal(empty.detailsMissing, 0);
assert.equal(empty.detailCoveragePercent, 0);
assert.equal(empty.listingSyncStale, true);
console.log('PASS active index coverage and missing detail counts.');
