import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const resourceRoot = resolve(root, 'Leasy.cl/dist/recursos');
const index = readFileSync(resolve(resourceRoot, 'index.html'), 'utf8');
const newsSection = index.split('<!-- Noticias verificadas de compras públicas -->')[1]?.split('<!-- Annual Studies & Downloadable Ebooks -->')[0];
assert.ok(newsSection, 'news section is present in Recursos');
assert.equal((newsSection.match(/data-market-news-card/g) ?? []).length, 6, 'exactly six verified news cards are shown');
assert.match(newsSection, /id="noticias-mercado-publico"/);
assert.doesNotMatch(newsSection, /Cargar más/i, 'there is no load-more button');

const expected = [
  ['alertas-conflictos-interes-enero-2026', '2026-01-21', 'https://www.chilecompra.cl/2026/01/chilecompra-detecta-potenciales-conflictos-de-interes-por-3-452-millones-tras-cruce-de-datos-masivo/'],
  ['directiva-44-inteligencia-artificial', '2026-03-13', 'https://www.chilecompra.cl/2026/03/chilecompra-actualiza-directiva-para-la-contratacion-de-proyectos-de-ciencia-de-datos-e-inteligencia-artificial/'],
  ['observatorio-informes-contraloria-septiembre-2026', '2026-09-29', 'https://www.chilecompra.cl/2026/09/observatorio-chilecompra-alerta-preventivamente-a-organismos-compradores-tras-derivar-56-informes-de-irregularidades-a-contraloria/'],
  ['orientaciones-compras-cierre-2026', '2026-10-13', 'https://www.chilecompra.cl/2026/10/chilecompra-entrega-orientaciones-tecnicas-para-fortalecer-la-eficiencia-de-las-compras-publicas-del-ultimo-trimestre-de-2026/'],
  ['directiva-47-ciberseguridad', '2026-10-20', 'https://www.chilecompra.cl/directivas-de-compra/'],
  ['plataforma-modular-primera-adjudicacion', '2026-11-26', 'https://www.chilecompra.cl/2026/11/plataforma-modular-de-mercado-publico-concreta-su-primera-adjudicacion-en-licitaciones-y-chilecompra-invita-a-mas-organismos-a-sumarse/'],
];

for (const [slug, date, source] of expected) {
  const pagePath = resolve(resourceRoot, 'noticias', slug, 'index.html');
  assert.ok(existsSync(pagePath), `standalone article route exists: ${slug}`);
  const page = readFileSync(pagePath, 'utf8');
  assert.match(page, new RegExp(`datetime="${date}"`), `${slug} keeps its verified date`);
  assert.ok(page.includes(source), `${slug} keeps its official source link`);
  assert.match(page, /Síntesis de Leasy/);
  assert.match(page, /Imagen: ChileCompra/);
  assert.doesNotMatch(page, /Rodrigo Astudillo|Director de Estrategia Pública|Autor:/i, `${slug} does not add author/person credit`);
  const image = page.match(/<img[^>]+src="([^"]+)"/);
  assert.ok(image, `${slug} has an article image`);
  assert.ok(existsSync(resolve(root, 'Leasy.cl/dist', image[1].replace(/^\//, ''))), `${slug} image asset exists locally`);
}

const app = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');
const onboarding = readFileSync(resolve(root, 'src/Onboarding.tsx'), 'utf8');
const authGate = readFileSync(resolve(root, 'src/AuthGate.tsx'), 'utf8');
assert.match(app, /navigate\(safeDestination, \{ replace: true \}\)/, 'existing post-auth destination behavior remains');
assert.match(app, /if \(location\.pathname === '\/onboarding'\)\s*\{\s*navigate\('\/', \{ replace: true \}\)/, 'completed onboarding still returns to the dashboard');
assert.match(onboarding, /onAuthenticated\(next\)/, 'company onboarding still completes through the authenticated session');
assert.match(authGate, /result\.emailVerified && !result\.activeCompanyId \? '\/onboarding' : returnTo \?\? '\/'/, 'email verification and registration keep their regular next route');
assert.match(app, /href="\/recursos\/#noticias-mercado-publico"/, 'the authenticated dashboard exposes the news link without changing its route');

console.log('PASS: six sourced news cards, images, dates, article routes, official links, and post-onboarding dashboard access.');
