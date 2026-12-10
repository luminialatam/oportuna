import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OpportunityInbox } from '../../src/OpportunityInbox.js';
import { OPPORTUNITY_FEED_FILTERS, SEARCH_FILTER_OPTIONS, opportunityAmountLabel, opportunityPrimaryFacts } from '../../src/opportunityPresentation.js';

const html = renderToStaticMarkup(React.createElement(OpportunityInbox, { csrfToken: '', onOpen: () => {}, onSave: async () => true }));
assert.match(html, /aria-label="Cargando oportunidades"/);
assert.equal((html.match(/class="opportunity-skeleton-row"/g) ?? []).length, 5, 'the default list view renders five Facebook-style loading skeletons');
assert.match(html, /Filtrar oportunidades/);
assert.deepEqual(OPPORTUNITY_FEED_FILTERS.map((filter) => filter.id), ['recommended', 'unread', 'discarded']);
assert.deepEqual(SEARCH_FILTER_OPTIONS.states.map((option) => option.value), ['', '5', '6', '8', '7']);
assert.deepEqual(SEARCH_FILTER_OPTIONS.matchLevels.map((option) => option.value), ['', 'high', 'medium', 'exploratory']);
assert.deepEqual(SEARCH_FILTER_OPTIONS.modalities.map((option) => option.value), ['', 'public', 'private', 'agile']);

const summary = opportunityPrimaryFacts({ organismo: 'Organismo de prueba', fecha_cierre: '2026-12-20', monto_estimado: 120000, moneda: 'CLP', monto_estado: 'published' });
assert.equal(summary.buyer, 'Organismo de prueba');
assert.equal(summary.close, '2026-12-20');
assert.equal(summary.amount, opportunityAmountLabel({ monto_estimado: 120000, moneda: 'CLP', monto_estado: 'published' }));
assert.equal(opportunityAmountLabel({ monto_estimado: null, monto_estado: 'not_public' }), 'No publicado en la ficha oficial');
assert.equal(opportunityAmountLabel({ monto_estimado: null, monto_estado: 'source_missing' }), 'Visible en la fuente, no cargado');
assert.equal(opportunityAmountLabel({ monto_estimado: null, monto_estado: 'unverified' }), 'No cargado');
assert.equal(opportunityPrimaryFacts({}).amount, null, 'unknown amounts stay out of the primary card facts');
process.stdout.write('PASS opportunity filters, initial loading skeleton, card facts, and published/missing amount distinctions.\n');
