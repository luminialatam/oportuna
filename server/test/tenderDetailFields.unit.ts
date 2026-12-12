import assert from 'node:assert/strict';
import { officialDetailEnvelope } from '../src/tenderDetailResponse.js';
import { officialBuyerFacts, officialMilestones, missingOfficialSections } from '../../src/tenderDetailFields.js';

const listing = {
  CodigoExterno: '1536771-19-LE26',
  Descripcion: 'Descripción oficial de prueba',
  Comprador: { NombreOrganismo: 'Organismo de prueba', NombreUnidad: 'Unidad de prueba', NombreUsuario: 'Responsable público', CargoUsuario: 'Encargado de compras' },
  Fechas: { FechaPublicacion: '2026-12-01T10:00:00', FechaFinal: '2026-12-03T10:00:00', FechaPubRespuestas: '2026-12-04T10:00:00', FechaCierre: '2026-12-05T10:00:00', FechaActoAperturaTecnica: '2026-12-05T10:01:00' },
  Items: { Cantidad: 1, Listado: [{ NombreProducto: 'Producto de prueba', Cantidad: 2, UnidadMedida: 'Unidad' }] },
  VisibilidadMonto: 0,
  MontoEstimado: null,
  TipoPago: 1,
};
const envelope = officialDetailEnvelope(listing, new Date('2026-12-10T12:00:00.000Z'));
assert.equal(envelope.source, 'mercadopublico');
assert.equal(envelope.sourceRetrievedAt, '2026-12-10T12:00:00.000Z');
assert.deepEqual(envelope.listing, listing, 'the detail response preserves the complete official API payload');
assert.deepEqual(officialBuyerFacts(listing.Comprador).find((fact) => fact.label === 'Responsable')?.value, 'Responsable público');
const milestones = officialMilestones(listing.Fechas);
assert.deepEqual(milestones.find((milestone) => milestone.label === 'Cierre del foro de preguntas')?.value, listing.Fechas.FechaFinal);
assert.deepEqual(milestones.find((milestone) => milestone.label === 'Publicación de respuestas')?.value, listing.Fechas.FechaPubRespuestas);
assert.deepEqual(milestones.find((milestone) => milestone.key === 'FechaActoAperturaTecnica')?.value, listing.Fechas.FechaActoAperturaTecnica);
assert.deepEqual(milestones.find((milestone) => milestone.key === 'FechaCierre')?.value, listing.Fechas.FechaCierre);
assert.equal(officialMilestones({}, '2026-12-05T10:00:00').find((milestone) => milestone.key === 'FechaCierre')?.value, '2026-12-05T10:00:00');
assert.ok(missingOfficialSections(listing).some((message) => message.includes('Bases y anexos')));
assert.ok(missingOfficialSections(listing).some((message) => message.includes('Criterios de evaluación')));
assert.ok(missingOfficialSections(listing).some((message) => message.includes('Garantías')));
assert.ok(missingOfficialSections({ ...listing, _detailStatus: 'pending' }).every((message) => message.includes('aún no cargado en la copia local')));
assert.ok(missingOfficialSections({ ...listing, _detailStatus: 'completed' }).every((message) => message.includes('no disponible en la API')));
assert.ok(missingOfficialSections({ ...listing, _detailStatus: 'empty' }).every((message) => message.includes('no informado por Mercado Público')));
assert.ok(missingOfficialSections({ ...listing, _detailStatus: 'failed' }).every((message) => message.includes('consulta a Mercado Público fallida')));
assert.ok(missingOfficialSections({ ...listing }).every((message) => message.includes('origen sin verificar')));
assert.deepEqual(missingOfficialSections({ ...listing, Documentos: [{ Nombre: 'Bases', Url: 'https://example.test/bases.pdf' }], CriteriosEvaluacion: [], Garantias: [] }), []);
process.stdout.write('PASS official tender detail response preserves API fields, provenance, buyer facts, milestones and explicit API gaps.\n');
