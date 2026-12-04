import assert from 'node:assert/strict';
import { billingReturnNotice } from './billingReturn';

assert.match(billingReturnNotice('?checkout=return&quote=untrusted'), /retorno del navegador no confirma ni activa un pago/);
assert.match(billingReturnNotice('?paymentMethod=registered'), /No se realizarán cargos automáticos/);
assert.match(billingReturnNotice('?paymentMethod=unverified'), /No pudimos confirmar/);
assert.equal(billingReturnNotice('?plan=pro'), '');
console.log('Retorno de Flow informa el estado sin activar planes desde parámetros del navegador.');
