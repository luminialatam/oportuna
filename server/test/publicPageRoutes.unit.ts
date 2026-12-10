import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
for (const path of ['/faq', '/ayuda']) {
  const html = readFileSync(join(root, ...path.split('/').filter(Boolean), 'index.html'), 'utf8');
  assert.match(html, /class="faq-list"/, `${path} renders the accessible FAQ list`);
  assert.match(html, /<details><summary>/, `${path} renders questions as expandable details`);
  assert.match(html, /Preguntas frecuentes<\/a>/, `${path} includes FAQ navigation`);
  assert.doesNotMatch(html, /undefined/, `${path} has no misaligned card content`);
}
const plans = readFileSync(join(root, 'planes', 'index.html'), 'utf8');
for (const plan of ['crece', 'vuela', 'brilla']) {
  assert.match(plans, new RegExp(`returnTo=%2Fapp%2Fplanes%3Fplan%3D${plan}`), `public plan ${plan} survives registration`);
}
console.log('Public page routes resolve to their own static index; API/app paths and traversal are excluded.');
