import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const paths = [
  '../../Leasy.cl/dist/index.html',
  '../../Leasy.cl/dist/producto/index.html',
  '../../Leasy.cl/dist/inteligencia/index.html',
  '../../Leasy.cl/dist/inteligencia/competencia/comparar/index.html',
];
const documents = await Promise.all(paths.map((path) => readFile(new URL(path, import.meta.url), 'utf8')));
const [home, product, intelligence, html] = documents;
assert.match(html, /Comparación de mercado no disponible/i);
assert.match(html, /no cuenta con información validada/i);
assert.match(html, /noindex, nofollow/i);
for (const page of documents) {
  assert.doesNotMatch(page, /\b\d{7,8}-[\dkK]\b/, 'public pages must not contain Chilean RUTs');
  assert.doesNotMatch(page, /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/, 'public pages must not contain email addresses');
  assert.doesNotMatch(page, /(?:CLP|UF|\$)\s*[\d.]+/i, 'public pages must not contain client prices or currency amounts');
  const visibleText = page.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(visibleText, /\b\d+(?:[.,]\d+)?\s*%/, 'public pages must not contain commercial percentages');
  assert.doesNotMatch(page, /fetch\s*\(|XMLHttpRequest|<script\b/i, 'public pages must not load customer data dynamically');
}
assert.match(home, /Encuentra oportunidades y organiza tu trabajo/);
assert.match(product, /Busca, evalúa y sigue oportunidades/);
assert.match(intelligence, /Consulta información de compras públicas/);
process.stdout.write('PASS public pages contain no unverified customer identifiers, prices, metrics, or data loaders.\n');
