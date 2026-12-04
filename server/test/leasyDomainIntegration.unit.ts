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
assert.match(authGate, /params\.get\('intent'\) === 'register' \? 'register'/);
assert.match(backend, /app\.get\('\/app\/\*'/);
assert.match(backend, /app\.get\('\*'/);
assert.match(globalPublicScript, /const APP_URL = '\/app\/login'/);
assert.match(globalPublicScript, /data-path.*solicitar-demo|Solicitar demo/);
assert.match(flowBilling, /\/app\/suscripcion\?checkout=return/);
assert.match(flowBilling, /\/api\/billing\/flow\/card-confirmation/);
process.env.CLIENT_ORIGIN = 'https://leasy.cl';
assert.equal(appBaseUrl(), 'https://leasy.cl/app');

for (const path of ['Leasy.cl/dist/index.html', 'Leasy.cl/dist/plan-catalog.json']) {
  assert.ok(existsSync(resolve(root, path)), `Existe el artefacto público ${path}`);
}
assert.ok(existsSync(resolve(root, 'dist/index.html')), 'La raíz de producción contiene el sitio público');
assert.ok(existsSync(resolve(root, 'dist/app/index.html')), 'La app compilada queda bajo /app');
assert.match(readFileSync(resolve(root, 'dist/app/index.html'), 'utf8'), /\/app\/assets\//);
assert.match(readFileSync(resolve(root, 'dist/index.html'), 'utf8'), /Leasy\.cl/);

assert.match(readFileSync(resolve(root, 'server/src/authMiddleware.ts'), 'utf8'), /Path=\/; HttpOnly; SameSite=Lax/);

console.log('Integración de rutas Leasy/Oportuna, API, sesión, CTAs y retorno Flow verificada.');
