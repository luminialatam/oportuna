import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { publicPageIndex } from '../src/publicPageRoutes.js';

const root = resolve('Leasy.cl/dist');
for (const path of [
  '/', '/producto', '/producto/', '/planes', '/planes/', '/faq', '/ayuda', '/buscar', '/inteligencia', '/recursos',
  '/nosotros', '/simulador', '/autores/rodrigo-astudillo', '/recursos/convenio-marco-2026',
  '/recursos/categoria/convenio-marco', '/inteligencia/competencia', '/inteligencia/competencia/comparar',
]) {
  if (path === '/') {
    assert.ok(existsSync(join(root, 'index.html')), 'public root index exists');
    continue;
  }
  const routeSegments = path === '/faq' ? ['ayuda'] : path.split('/').filter(Boolean);
  const expected = join(root, ...routeSegments, 'index.html');
  assert.equal(publicPageIndex(root, path), expected, 'public route ' + path + ' resolves to its own page');
}
for (const path of ['/api/health', '/app/login', '/app/planes', '/../package.json', '/producto/../../package.json']) {
  assert.equal(publicPageIndex(root, path), null, 'reserved or unsafe route ' + path + ' is not treated as a public page');
}
for (const path of ['/faq', '/ayuda']) {
  const pageSegments = path === '/faq' ? ['ayuda'] : path.split('/').filter(Boolean);
  const html = readFileSync(join(root, ...pageSegments, 'index.html'), 'utf8');
  assert.match(html, /Preguntas frecuentes/i, path + ' identifies the help content');
  assert.ok(html.includes('leasy-global.js'), path + ' loads shared navigation and CTAs');
  assert.doesNotMatch(html, /undefined/, path + ' has no malformed content');
}
const plans = readFileSync(join(root, 'planes', 'index.html'), 'utf8');
const planRenderer = readFileSync(join(root, 'leasy-global.js'), 'utf8');
assert.match(plans, /data-leasy-plan-catalog/);
assert.ok(planRenderer.includes('?plan=${encodeURIComponent(plan.id)}&intent=register'));
console.log('Public page routes resolve to their own static index; API/app paths and traversal are excluded.');