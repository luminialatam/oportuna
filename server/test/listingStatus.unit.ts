import assert from 'node:assert/strict';
import { listingAvailability } from '../src/listingStatus.js';
import { defaultOpenListingClause } from '../src/searchAvailability.js';

const afterOvenDeadline = Date.parse('2026-11-02T18:02:00Z');
assert.deepEqual(listingAvailability(5, '2026-11-02T18:01:00Z', afterOvenDeadline), {
  status: 'expired', label: 'Plazo vencido; verificar estado actualizado', isOpen: false,
});
assert.equal(listingAvailability(5, '2026-11-03T18:01:00Z', afterOvenDeadline).isOpen, true, 'the dishwasher remains open before its listed deadline');
assert.equal(listingAvailability(5, '2026-11-05T18:30:00Z', afterOvenDeadline).isOpen, true, 'the known pendones case remains open before its listed deadline');
assert.equal(listingAvailability(5, null, afterOvenDeadline).isOpen, null, 'a published state without a close date is not asserted open');
assert.equal(listingAvailability(6, '2026-11-05T18:30:00Z', afterOvenDeadline).isOpen, false, 'a closed source state wins over a future cached deadline');
assert.equal(defaultOpenListingClause([], null), '(l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP()))',
  'free-text search excludes closed and expired listings by default');
assert.equal(defaultOpenListingClause([5], null), '(l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP()))',
  'an explicit published-state filter still excludes expired listings');
assert.equal(defaultOpenListingClause([6], null), null, 'an explicit closed-state search can include historical listings');
assert.equal(defaultOpenListingClause([], '2773-490-COT26'), '(l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP()))', 'an exact-code lookup remains exact while excluding expired published listings');
console.log('PASS listing status and search defaults: free-text and exact-code searches exclude known expired notices; explicit historical-state lookups remain available.');
