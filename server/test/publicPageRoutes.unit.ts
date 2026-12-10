import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { publicPageIndex } from '../src/publicPageRoutes.js';

const root = resolve('Leasy.cl/dist');
for (const path of [
  '/producto', '/producto/', '/planes', '/faq', '/ayuda', '/buscar', '/inteligencia', '/recursos',
  '/nosotros', '/simulador', '/autores/rodrigo-astudillo', '/recursos/convenio-marco-2026',
  '/recursos/categoria/convenio-marco', '/inteligencia/competencia', '/inteligencia/competencia/comparar',
]) {
  const expected = join(root, ...path.split('/').filter(Boolean), 'index.html');
  assert.equal(publicPageIndex(root, path), expected, `public route ${path} resolves to its own page`);
}
for (const path of ['/api/health', '/app/login', '/app/planes', '/../package.json', '/producto/../../package.json']) {
  assert.equal(publicPageIndex(root, path), null, `reserved or unsafe route ${path} is not treated as a public page`);
}
console.log('Public page routes resolve to their own static index; API/app paths and traversal are excluded.');
