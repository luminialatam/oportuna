import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OpportunityInbox, OpportunityResultsToolbar } from '../../src/OpportunityInbox.js';
import { OPPORTUNITY_FEED_FILTERS, SEARCH_FILTER_OPTIONS, opportunityAmountLabel, opportunityPrimaryFacts } from '../../src/opportunityPresentation.js';

const html = renderToStaticMarkup(React.createElement(OpportunityInbox, { csrfToken: '', onOpen: () => {}, onSave: async () => true }));
assert.match(html, /aria-label="Cargando oportunidades"/);
assert.equal((html.match(/class="opportunity-skeleton-row"/g) ?? []).length, 5, 'the default list view renders five Facebook-style loading skeletons');
assert.match(html, /Cargando oportunidades…/);
assert.ok(html.indexOf('class="opportunity-results-toolbar"') < html.indexOf('aria-label="Cargando oportunidades"'), 'the reserved view row remains immediately above loading results');
assert.match(html, /Filtrar oportunidades/);

const renderToolbar = (state: Partial<React.ComponentProps<typeof OpportunityResultsToolbar>> = {}) => renderToStaticMarkup(React.createElement(OpportunityResultsToolbar, {
  loading: false, error: '', count: 4, total: 12, indexedMode: false, empty: false, view: 'list', onViewChange: () => {}, ...state,
}));
const toolbarStates = [
  [renderToolbar({ loading: true }), 'Cargando oportunidades…'],
  [renderToolbar({ error: 'API unavailable' }), 'Oportunidades no disponibles'],
  [renderToolbar({ empty: true, count: 0 }), 'No hay oportunidades para mostrar'],
  [renderToolbar(), 'Mostrando 4 de 12 oportunidades'],
] as const;
for (const [markup, label] of toolbarStates) {
  assert.equal((markup.match(/class="opportunity-results-toolbar"/g) ?? []).length, 1, 'each state reserves exactly one toolbar row');
  assert.equal((markup.match(/aria-label="Vista de oportunidades"/g) ?? []).length, 1, 'the view selector remains present in every state');
  assert.match(markup, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(markup.indexOf('class="opportunity-result-count"') < markup.indexOf('aria-label="Vista de oportunidades"'), 'status stays left of the right-aligned toggle');
}
const toolbarStyles = readFileSync('src/styles.css', 'utf8');
assert.match(toolbarStyles, /\.opportunity-results-toolbar\{display:grid;grid-template-columns:minmax\(0,1fr\) auto;align-items:center;min-height:48px/);
assert.match(toolbarStyles, /@media\(max-width:600px\)\{\.opportunity-results-toolbar\{grid-template-columns:minmax\(0,1fr\) auto/);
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
const appSource = readFileSync('src/App.tsx', 'utf8');
assert.doesNotMatch(appSource, /👋/u, 'dashboard greeting has no hand emoji');
assert.doesNotMatch(appSource, /section !== 'Resumen' && <div className="flex items-center gap-2 text-xs text/, 'the header has no redundant section breadcrumb');
assert.match(appSource, /\{\/\* Primary navigation/, 'navigation remains in the sidebar');
assert.match(appSource, /className="summary-company-selector"/, 'active company is displayed in the header');
const sidebarMarkup = appSource.split('{/* Brand header */}')[1]?.split('{/* Primary navigation')[0] ?? '';
assert.doesNotMatch(sidebarMarkup, /Empresa activa/, 'active company block is removed from below the logo');
assert.match(appSource, /useState<'ficha' \| 'resumen'.*\('ficha'\)/, 'tender detail opens on official data instead of AI evaluation');
assert.match(appSource, /Datos oficiales/);
assert.match(appSource, /detailUpdatedAt/);
assert.match(appSource, /detailRetrievedAt/);
assert.match(appSource, /Mercado Público consultado/);
assert.doesNotMatch(appSource, /api<\{ listing: any; source: string; sourceRetrievedAt\?: string \}>\(`\/api\/licitaciones\/\$\{encodeURIComponent\(code\)\}\/oficial`\)/, 'opening a tender does not query Mercado Público automatically');
assert.doesNotMatch(appSource, /void analyzeListing\(code\)/, 'opening a tender does not start AI analysis automatically');
process.stdout.write('PASS opportunity filters, initial loading skeleton, card facts, and published/missing amount distinctions.\n');
