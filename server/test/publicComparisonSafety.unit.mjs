import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const path = new URL('../../Leasy.cl/dist/inteligencia/competencia/comparar/index.html', import.meta.url);
const html = await readFile(path, 'utf8');
assert.match(html, /Comparación de mercado no disponible/i);
assert.match(html, /no cuenta con información validada/i);
assert.match(html, /noindex, nofollow/i);
assert.doesNotMatch(html, /\b\d{7,8}-[\dkK]\b/, 'public comparison must not contain Chilean RUTs');
assert.doesNotMatch(html, /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/, 'public comparison must not contain email addresses');
assert.doesNotMatch(html, /(?:CLP|UF|\$)\s*[\d.]+/i, 'public comparison must not contain prices or currency amounts');
const visibleText = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ');
assert.doesNotMatch(visibleText, /\b\d+(?:[.,]\d+)?\s*%/, 'public comparison must not contain commercial percentages');
assert.doesNotMatch(html, /fetch\s*\(|XMLHttpRequest|<script\b/i, 'public comparison must not load customer data dynamically');
process.stdout.write('PASS public comparison is a neutral placeholder without customer identifiers, prices, metrics, or data loaders.\n');
