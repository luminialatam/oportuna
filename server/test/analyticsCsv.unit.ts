import assert from 'node:assert/strict';
import { formatAnalyticsCsvRows } from '../src/analyticsCsv.js';

const header = formatAnalyticsCsvRows([], true);
assert.ok(header.startsWith('\uFEFF"Código";"Oportunidad"'));
const row = formatAnalyticsCsvRows([{ codigo_externo: 'A-1', nombre: '=HYPERLINK("x")', organismo: 'Municipalidad; Norte', region: null, modality: 'LE', codigo_estado: 5, fecha_publicacion: null, fecha_cierre: '2026-12-01', monto_estimado: 123, moneda: 'CLP', items: 2 }]);
assert.match(row, /"'=HYPERLINK\(""x""\)"/);
assert.match(row, /"Municipalidad; Norte"/);
assert.ok(row.endsWith('\r\n'));
assert.equal(formatAnalyticsCsvRows([], false), '');

process.stdout.write('analytics CSV formatter: PASS\n');
