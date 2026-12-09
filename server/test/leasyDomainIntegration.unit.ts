import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { appBaseUrl } from '../src/emailService.js';

const root = process.cwd();
const viteConfig = readFileSync(resolve(root, 'vite.config.ts'), 'utf8');
const routerEntry = readFileSync(resolve(root, 'src/main.tsx'), 'utf8');
const authGate = readFileSync(resolve(root, 'src/AuthGate.tsx'), 'utf8');
const backend = readFileSync(resolve(root, 'server/src/index.ts'), 'utf8');
const flowBilling = readFileSync(resolve(root, 'server/src/billingService.ts'), 'utf8');
const globalPublicScript = readFileSync(resolve(root, 'Leasy.cl/dist/leasy-global.js'), 'utf8');

assert.match(viteConfig, /base:\s*['"]\/app\//);
assert.match(viteConfig, /proxy:\s*\{\s*['"]\/api['"]:\s*['"]http:\/\/127\.0\.0\.1:4001['"]/);
assert.match(routerEntry, /BrowserRouter basename="\/app"/);
const appRouter = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');
assert.match(appRouter, /authState === 'anonymous'[\s\S]*?navigate\(appLoginPath\(destination\)/);
assert.match(appRouter, /const safeDestination = appRouteFromReturnTo\(requested\) \?\? '\/'[\s\S]*?navigate\(plan \? `\/planes\?plan=/);
assert.match(appRouter, /'Plan y suscripción': '\/planes'/);
const authUi = readFileSync(resolve(root, 'src/AuthGate.tsx'), 'utf8');
assert.match(authUi, /appRouteFromReturnTo\(params\.get\('returnTo'\)\)/);
assert.match(authUi, /returnTo \?\? \(selectedPlan \? `\/planes\?plan=/);
assert.match(appRouter, /location\.pathname === '\/login'[\s\S]*?const safeDestination = appRouteFromReturnTo\(requested\) \?\? '\/'[\s\S]*?navigate\(plan \? `\/planes\?plan=/);
assert.match(authGate, /params\.get\('intent'\) === 'register' \? 'register'/);
assert.match(backend, /app\.get\('\/app\/\*'/);
assert.match(backend, /app\.get\('\/app',[\s\S]*?sendFile\(appIndex/);
assert.match(backend, /if \(req\.path === '\/'\) return res\.sendFile\(join\(frontendDirectory, 'index\.html'\)/);
assert.match(backend, /req\.path === '\/api' \|\| req\.path\.startsWith\('\/api\/'\)/);
assert.match(backend, /app\.get\('\*'/);
assert.match(globalPublicScript, /const APP_URL = '\/app\/login'/);
assert.match(globalPublicScript, /function routeFor[\s\S]*demo[\s\S]*DEMO_URL/);
assert.match(globalPublicScript, /function connectPublicSearch[\s\S]*window\.location\.assign\('\/app\/buscar'\)/);
assert.match(flowBilling, /\/app\/planes\?checkout=return/);
assert.match(flowBilling, /\/api\/billing\/flow\/card-confirmation/);
process.env.CLIENT_ORIGIN = 'https://leasy.cl';
assert.equal(appBaseUrl(), 'https://leasy.cl/app');

for (const path of ['Leasy.cl/dist/index.html', 'Leasy.cl/dist/plan-catalog.json']) {
  assert.ok(existsSync(resolve(root, path)), `Existe el artefacto público ${path}`);
}
for (const path of [
  'Leasy.cl/dist/producto/index.html',
  'Leasy.cl/dist/buscar/index.html',
  'Leasy.cl/dist/inteligencia/index.html',
  'Leasy.cl/dist/planes/index.html',
  'Leasy.cl/dist/recursos/index.html',
  'Leasy.cl/dist/recursos/convenio-marco-2026/index.html',
  'Leasy.cl/dist/recursos/categoria/convenio-marco/index.html',
  'Leasy.cl/dist/ayuda/index.html',
  'Leasy.cl/dist/inteligencia/competencia/index.html',
  'Leasy.cl/dist/inteligencia/competencia/comparar/index.html',
  'Leasy.cl/dist/simulador/index.html',
  'Leasy.cl/dist/autores/rodrigo-astudillo/index.html',
]) assert.ok(existsSync(resolve(root, path)), `Existe la pantalla Stitch ${path}`);
const publicHome = readFileSync(resolve(root, 'Leasy.cl/dist/index.html'), 'utf8');
const publicExplorer = readFileSync(resolve(root, 'Leasy.cl/dist/buscar/index.html'), 'utf8');
const publicPlans = readFileSync(resolve(root, 'Leasy.cl/dist/planes/index.html'), 'utf8');
const competitionPage = readFileSync(resolve(root, 'Leasy.cl/dist/inteligencia/competencia/index.html'), 'utf8');
assert.match(publicHome, /id="mockup"[\s\S]*?Vista de demostración/);
assert.match(publicHome, /\/app\/login\?intent=register/);
assert.match(publicHome, /Solicitar demo/);
assert.match(publicHome, /leasy-global\.js\?v=stitch-20261204-2/);
assert.match(publicExplorer, /<a[^>]*id="searchTrigger"[^>]*href="\/app\/buscar"/);
assert.doesNotMatch(publicExplorer, /<button[^>]*id="searchTrigger"/);
assert.doesNotMatch(publicHome, /1\.500 proveedores/);
assert.match(publicPlans, /data-leasy-plan-catalog/);
assert.doesNotMatch(publicPlans, /2,2 UF|3,2 UF|5,0 UF|14 días/);
assert.doesNotMatch(publicPlans, /Facturación Anual|Ahorra 15%|Todos los planes incluyen/);
assert.match(publicPlans, /Escala y Pro incluyen 30 días de prueba; Crece es gratuito/);
assert.match(competitionPage, /Vista de demostración/);
assert.doesNotMatch(competitionPage, /Laboratorios Chile S\.A\./);
assert.ok(existsSync(resolve(root, 'dist/index.html')), 'La raíz de producción contiene el sitio público');
assert.ok(existsSync(resolve(root, 'dist/app/index.html')), 'La app compilada queda bajo /app');
assert.match(readFileSync(resolve(root, 'dist/app/index.html'), 'utf8'), /\/app\/assets\//);
assert.match(readFileSync(resolve(root, 'dist/index.html'), 'utf8'), /<title>Leasy \| Oportunidades/);
assert.match(readFileSync(resolve(root, 'dist/planes/index.html'), 'utf8'), /data-leasy-plan-catalog/);

assert.match(readFileSync(resolve(root, 'server/src/authMiddleware.ts'), 'utf8'), /Path=\/; HttpOnly; SameSite=Lax/);

console.log('Integración de rutas Leasy/Oportuna, API, sesión, CTAs y retorno Flow verificada.');
