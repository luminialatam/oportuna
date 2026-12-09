import assert from 'node:assert/strict';
import { appLoginPath, appRouteFromReturnTo } from './appRoutes.js';

assert.equal(appRouteFromReturnTo('/app'), '/');
assert.equal(appRouteFromReturnTo('/app/planes?checkout=return#billing'), '/planes?checkout=return#billing');
assert.equal(appRouteFromReturnTo('/app/oportunidades?codigo=1'), '/oportunidades?codigo=1');
assert.equal(appRouteFromReturnTo('/planes'), null);
assert.equal(appRouteFromReturnTo('https://attacker.example/app/planes'), null);
assert.equal(appRouteFromReturnTo('/app//attacker.example'), null);
assert.equal(appLoginPath('/app/planes?plan=pro'), '/login?returnTo=%2Fapp%2Fplanes%3Fplan%3Dpro');

console.log('Rutas de acceso: destino interno conservado y destinos externos o ambiguos rechazados.');
