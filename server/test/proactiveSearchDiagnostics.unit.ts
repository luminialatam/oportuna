import assert from 'node:assert/strict';
import { safeProactiveSearchStage } from '../src/proactiveSearchDiagnostics.js';

assert.equal(safeProactiveSearchStage('proactive-search'), 'proactive-search');
assert.equal(safeProactiveSearchStage('automation'), 'automation');
assert.equal(safeProactiveSearchStage('password=secret'), null);
assert.equal(safeProactiveSearchStage(new Error('private error')), null);
assert.equal(safeProactiveSearchStage(undefined), null);
process.stdout.write('proactiveSearchDiagnostics.unit: ok\n');
