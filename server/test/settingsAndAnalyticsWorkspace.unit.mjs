import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/App.tsx', 'utf8');
const analytics = readFileSync('src/AnalyticsWorkspace.tsx', 'utf8');
const server = readFileSync('server/src/index.ts', 'utf8');
const status = readFileSync('src/OpportunityUpdateStatus.tsx', 'utf8');

assert.equal((app.match(/name: 'Inteligencia de mercado'/g) ?? []).length, 1, 'sidebar has one market intelligence entry');
assert.match(app, /PATH_SECTIONS\['\/inteligencia-mercado\/analitica'\] = 'Inteligencia de mercado'/, 'old analytics route remains compatible');
assert.match(app, /section === 'Inteligencia de mercado' && \(\s*<AnalyticsWorkspace/, 'market intelligence opens the combined workspace');
assert.doesNotMatch(app, /section === 'Analítica'/, 'there is no separate analytics page');
assert.match(analytics, /Resumen para proveedores/);
assert.match(analytics, /Organismo con más fichas/);
assert.match(analytics, /Categoría más presente/);
assert.match(analytics, /data\.methodology\.source/);
assert.match(analytics, /analytics-provider-overview-grid/);
assert.match(status, /Actualización de oportunidades/);
assert.match(status, /Próxima actualización/);
assert.doesNotMatch(status, /MySQL|\.env|ticket|infraestructura/i);
assert.match(server, /app\.get\('\/api\/company\/opportunity-refresh',requireDb,requireCompanyRole\('admin','collaborator','read_only'\)/);
assert.match(server, /app\.use\('\/api\/configuracion',requireAuth,requirePlatformAdmin\)/);
assert.match(app, /'Administración de sincronización'\) && !isPlatformAdmin/);
assert.match(app, /section === 'Administración de sincronización' && isPlatformAdmin/);
console.log('PASS: una página unificada, alias de ruta y separación de estado de cliente frente a API interna de plataforma.');
