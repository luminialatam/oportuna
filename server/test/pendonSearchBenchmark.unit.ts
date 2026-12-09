import assert from 'node:assert/strict';
import { scoreCatalogMatch } from '../src/commercialMatching.js';

// Benchmark transcribed from the 20 procurement codes and titles supplied by the user.
// This tests relevance only; it does not claim that every row is present in the live index.
const listings = [
  ['2773-490-COT26', 'Pendon roller 80x200 y pendon roller a4 full color'],
  ['2333-844-COT26', 'Pendones y otros'],
  ['1211992-297-COT26', 'Adquisicion de pendones'],
  ['1350133-22-COT26', 'Adquisición de pendón roller de pvc'],
  ['1237328-382-COT26', 'Pendon / cgr n° 6020260039; 4820260174; 3120260040; 3120260039; 2920260103; 2720260126'],
  ['4144-362-COT26', 'Se requiere a adquisicion de pendon y materiales de difusion, programa oficina local de la niñez'],
  ['1082957-264-COT26', 'Adquisición de pendones. oficina regional de prochile o’higgins'],
  ['4555-163-COT26', 'adquisición de pendón roller para los centros de salud'],
  ['1057536-1608-COT26', 'Adquisicion de dos pendones'],
  ['1216062-610-COT26', 'adquisición de material gráfico y difusión impresa: trípticos, pendones, afiches y flyers'],
  ['5052-479-COT26', 'Adquisicion de pendon tipo araña'],
  ['1663-1099-COT26', 'Diseño de carteles, pendon personalizado y manuales'],
  ['1428662-203-COT26', 'Adquisicion de impresora multifuncional y pendon para salud respiratoria'],
  ['1426096-8-COT26', 'Adquisición pendones, panel araña, toldo y otros'],
  ['1510-258-COT26', 'Adquisición de pendon araña y 5 toldos'],
  ['4284-216-L126', 'Adquisición de materiales y útiles quirúrgicos toldos y pendones'],
  ['1483311-47-COT26', 'Adquisición de pendones y panel araña'],
  ['1057420-68-COT26', 'Adquisición de pendones y material educativo para el hospital de huépil'],
  ['1039-183-COT26', 'pendones de prevención de incendios forestales'],
  ['1096351-40-COT26', 'Cotizacion, articulos de impresion'],
] as const;

const product = {
  nombre: 'pendones',
  categoria: 'impresión gráfica',
  palabrasClave: ['pendón', 'pendones'],
  sinonimos: ['pendón roller', 'pendón araña', 'panel araña', 'material gráfico', 'difusión impresa'],
  terminosRelacionados: ['material de difusión', 'impresión de gran formato'],
  aplicaciones: [],
  profileTerms: [],
};

const titleMatches = listings.filter(([, title]) => scoreCatalogMatch(product, title, '', '') !== null);
assert.equal(titleMatches.length, 19, '19 supplied notices contain direct, relevant evidence in their titles.');
assert.equal(titleMatches.some(([code]) => code === '1096351-40-COT26'), false,
  'A generic title must not be promoted without evidence from the official description or line items.');
assert.ok(scoreCatalogMatch(product, 'Cotizacion, articulos de impresion', '', 'Pendón roller para actividad institucional'),
  'The generic-title notice becomes searchable when its indexed official line item contains the product.');

console.log('pendonSearchBenchmark.unit: 19/20 titles matched; generic title requires indexed line-item evidence.');
