import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { appLoginPath, appRouteFromReturnTo } from './appRoutes.js';

assert.equal(appRouteFromReturnTo('/app'), '/');
assert.equal(appRouteFromReturnTo('/app/planes?checkout=return#billing'), '/planes?checkout=return#billing');
assert.equal(appRouteFromReturnTo('/app/oportunidades?codigo=1'), '/oportunidades?codigo=1');
assert.equal(appRouteFromReturnTo('/app/resumen-v2'), '/resumen-v2');
assert.equal(appRouteFromReturnTo('/planes'), null);
assert.equal(appRouteFromReturnTo('https://attacker.example/app/planes'), null);
assert.equal(appRouteFromReturnTo('/app//attacker.example'), null);
assert.equal(appLoginPath('/app/planes?plan=pro'), '/login?returnTo=%2Fapp%2Fplanes%3Fplan%3Dpro');

const root = process.cwd();
const entry = readFileSync(resolve(root, 'src/main.tsx'), 'utf8');
const app = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');
const authGate = readFileSync(resolve(root, 'src/AuthGate.tsx'), 'utf8');
const server = readFileSync(resolve(root, 'server/src/index.ts'), 'utf8');
assert.match(entry, /BrowserRouter basename="\/app"/);
assert.match(app, /authState === 'anonymous'[\s\S]*?navigate\(appLoginPath\(destination\)/);
assert.match(app, /location\.pathname === '\/login'[\s\S]*?appRouteFromReturnTo\(requested\)/);
assert.match(app, /'Plan y suscripción': '\/planes'/);
assert.match(app, /'Resumen V2 · vista previa': '\/resumen-v2'/);
assert.match(app, /section === 'Resumen V2 · vista previa'[\s\S]*?<SummaryV2/);
assert.match(authGate, /appRouteFromReturnTo\(params\.get\('returnTo'\)\)/);
assert.match(authGate, /returnTo \?\? '\/'/);
assert.match(server, /app\.get\('\/app',[\s\S]*?sendFile\(appIndex/);
assert.match(server, /app\.get\(\['\/planes','\/planes\/'\]/);
assert.match(server, /if \(req\.path === '\/api' \|\| req\.path\.startsWith\('\/api\/'\)\) return next\(\)/);

console.log('Rutas de acceso: destino interno conservado y destinos externos o ambiguos rechazados.');
