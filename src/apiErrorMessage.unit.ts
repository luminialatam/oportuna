import assert from 'node:assert/strict';
import { apiErrorMessage } from './apiErrorMessage.js';

assert.equal(apiErrorMessage(500), 'El servidor respondió HTTP 500 sin entregar un detalle. Revisa el log del servidor.');
assert.equal(apiErrorMessage(503, 'Flow no disponible'), 'Flow no disponible');
assert.equal(apiErrorMessage(403, ''), 'No se pudo completar la solicitud (HTTP 403).');
console.log('PASS API errors preserve server messages and expose empty HTTP failures.');
