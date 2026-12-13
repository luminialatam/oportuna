import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isValidChileanCompanyRut, splitOnboardingList, validateOnboardingStep } from './onboardingValidation.js';
import { NoCompanyOnboarding } from './Onboarding.js';

function rutFor(body: number) {
  let factor = 2, sum = 0;
  for (let index = String(body).length - 1; index >= 0; index--) { sum += Number(String(body)[index]) * factor; factor = factor === 7 ? 2 : factor + 1; }
  const value = 11 - sum % 11;
  return `${body}-${value === 11 ? '0' : value === 10 ? 'K' : value}`;
}
const sample = rutFor(10_000_000);
assert.equal(isValidChileanCompanyRut(sample), true);
assert.equal(isValidChileanCompanyRut(sample.replace(/.$/, '0')), false);
assert.equal(isValidChileanCompanyRut(''), false);
assert.deepEqual(splitOnboardingList('equipo, servicio\nequipo; servicio'), ['equipo', 'servicio']);

const onboardingValues = { contactRole: '', rut: sample, razonSocial: 'Empresa QA', nombreComercial: 'Marca QA', rubroPrincipal: 'Servicios', emailContacto: 'qa@example.invalid', sitioWeb: '' };
assert.match(validateOnboardingStep(0, onboardingValues) ?? '', /función/);
assert.equal(validateOnboardingStep(0, { ...onboardingValues, contactRole: 'Administración' }), null);
assert.match(validateOnboardingStep(1, { ...onboardingValues, rut: sample.replace(/.$/, '0') }) ?? '', /validación matemática/);
assert.equal(validateOnboardingStep(1, onboardingValues), null);
assert.match(validateOnboardingStep(2, { ...onboardingValues, emailContacto: 'correo-inválido' }) ?? '', /email/);
assert.match(validateOnboardingStep(2, { ...onboardingValues, sitioWeb: 'dominio-inválido' }) ?? '', /dirección web/);
assert.equal(validateOnboardingStep(2, onboardingValues), null);

const markup = renderToStaticMarkup(React.createElement(NoCompanyOnboarding, { session: { authenticated:true,csrfToken:'csrf-test',userId:1,email:'qa@example.invalid',firstName:'Cuenta',lastName:'QA',platformRole:'user',emailVerified:true,activeCompanyId:null,role:null,memberships:[] }, onAuthenticated: () => {} }));
assert.match(markup, /Paso 1 de 4/);
assert.match(markup, /¿Cuál es tu función en la empresa\?/);
assert.doesNotMatch(markup, /76\.123\.456/);
assert.doesNotMatch(markup, /30 días de prueba|prueba gratis/i);
console.log('PASS validación matemática, pasos 1–3, lista de datos y primer paso accesible del onboarding.');
