import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixedEnvironment } from '../../deploy/sharkasp/sharkasp-runtime-config.mjs';

const origins = fixedEnvironment.CLIENT_ORIGIN.split(',');
assert.equal(origins[0], 'https://leasy.cl', 'canonical email and CORS origin must be leasy.cl');
assert.deepEqual(origins, [
  'https://leasy.cl',
  'https://www.leasy.cl',
  'https://tailflow.pro',
  'https://www.tailflow.pro',
  'https://luminiadev-001-site5.ltempurl.com',
], 'legacy/provider origins remain allowed while their dependencies are active');

const proactiveWorkflow = readFileSync(new URL('../../.github/workflows/proactive-search.yml', import.meta.url), 'utf8');
assert.match(proactiveWorkflow, /https:\/\/leasy\.cl\/api\/internal\/proactive-search\/run/);
assert.doesNotMatch(proactiveWorkflow, /https:\/\/tailflow\.pro\/api\/internal\/proactive-search\/run/);
const ciWorkflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
assert.match(ciWorkflow, /smoke-test\.mjs https:\/\/leasy\.cl/);
const smokeScript = readFileSync(new URL('../../deploy/sharkasp/smoke-test.mjs', import.meta.url), 'utf8');
assert.match(smokeScript, /process\.argv\[2\] \|\| 'https:\/\/leasy\.cl'/);
const repairWorkflow = readFileSync(new URL('../../.github/workflows/sharkasp-bootstrap-repair.yml', import.meta.url), 'utf8');
assert.match(repairWorkflow, /https:\/\/leasy\.cl\/api\/health/);
assert.match(repairWorkflow, /https:\/\/tailflow\.pro\//, 'the legacy domain remains monitored until a redirect is deliberately verified');

process.stdout.write('PASS SharkASP uses leasy.cl as canonical origin; cron and smoke checks target leasy.cl; legacy/provider origins remain transitional.\n');

const bootstrap = readFileSync(new URL('../../sharkasp-bootstrap.mjs', import.meta.url), 'utf8');
for (const key of [
  'APP_PUBLIC_URL', 'FLOW_ENV', 'FLOW_API_KEY', 'FLOW_SECRET_KEY',
  'FLOW_PRODUCTION_API_KEY', 'FLOW_PRODUCTION_SECRET_KEY',
  'FLOW_SANDBOX_API_KEY', 'FLOW_SANDBOX_SECRET_KEY',
  'FLOW_PRODUCTION_ACTIONS_ENABLED',
]) assert.match(bootstrap, new RegExp(`'${key}'`), `private file accepts inert configuration key ${key}`);
assert.match(bootstrap, /inertPrivateVariableNames\.has\(name\)[\s\S]*?continue;/,
  'Flow credentials stay out of process.env until their dedicated runtime is deployed');
assert.match(bootstrap, /if \(!inertPrivateVariableNames\.has\(name\)\) process\.env\[name\] = value;/,
  'only active private runtime variables are loaded');
