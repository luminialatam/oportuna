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

const { runInNewContext } = await import('node:vm');
const { resolve, relative, isAbsolute, sep } = await import('node:path');
const loaderSource = bootstrap.slice(bootstrap.indexOf('const privateVariableNames = ['), bootstrap.indexOf('function safeError('));
assert.ok(loaderSource.includes('function loadPrivateSecrets()'), 'test exercises the actual bootstrap loader');
function checkPrivateLoader(values, initialEnv = {}) {
  const serialized = JSON.stringify(values);
  const env = { ...initialEnv };
  const result = runInNewContext(loaderSource + '\nloadPrivateSecrets();', {
    appRoot: resolve('/app'), process: { env, platform: 'linux' },
    resolve, relative, isAbsolute, sep,
    existsSync: () => true,
    lstatSync: () => ({ isSymbolicLink: () => false, isFile: () => true, size: serialized.length, mode: 0o600 }),
    realpathSync: (path) => path,
    readFileSync: () => serialized,
  });
  return { result, env };
}
const privateFixture = {
  DB_HOST: 'mysql.example.invalid', DB_PORT: '3306', DB_NAME: 'qa_only', DB_USER: 'qa_only',
  DB_SSL_SHARKASP_COMPAT: 'true', CLIENT_ORIGIN: 'https://app.example.invalid', ENRICHMENT_WORKER_ENABLED: 'true',
  DB_PASSWORD: 'fixture-password-only', MERCADOPUBLICO_TICKET: 'fixture-ticket-only',
  SYNC_API_TOKEN: 'fixture-token-only'.padEnd(40, 'x'),
  APP_PUBLIC_URL: 'https://app.example.invalid', FLOW_ENV: 'sandbox',
  FLOW_API_KEY: 'fixture-flow-key-only', FLOW_SECRET_KEY: 'fixture-flow-secret-only',
};
const acceptedPrivate = checkPrivateLoader(privateFixture);
assert.equal(acceptedPrivate.result.source, 'private_file', 'the deployed private-file key set must not prevent startup');
for (const key of ['DB_HOST','DB_PORT','DB_NAME','DB_USER','DB_SSL_SHARKASP_COMPAT','CLIENT_ORIGIN','ENRICHMENT_WORKER_ENABLED']) {
  assert.equal(acceptedPrivate.env[key], privateFixture[key], key + ' is loaded from the private file');
}
for (const key of ['APP_PUBLIC_URL','FLOW_ENV','FLOW_API_KEY','FLOW_SECRET_KEY']) {
  assert.equal(acceptedPrivate.env[key], undefined, key + ' stays inert until the billing runtime is released');
}
assert.match(checkPrivateLoader({ ...privateFixture, UNRECOGNIZED_RUNTIME_KEY: 'not-allowed' }).result.error, /campos no permitidos/);
assert.match(checkPrivateLoader({ ...privateFixture, CLIENT_ORIGIN: '' }).result.error, /vacío o no textual/);
assert.match(checkPrivateLoader({ ...privateFixture, DB_PORT: 3306 }).result.error, /vacío o no textual/);
const sandboxFixture = { ...privateFixture, FLOW_SANDBOX_ENABLED: 'true',
  FLOW_SANDBOX_PUBLIC_URL: 'https://qa.example.invalid',
  FLOW_SANDBOX_API_KEY: 'sandbox-fixture-key', FLOW_SANDBOX_SECRET_KEY: 'sandbox-fixture-secret' };
const optedIn = checkPrivateLoader(sandboxFixture);
assert.equal(optedIn.env.FLOW_SANDBOX_API_KEY, sandboxFixture.FLOW_SANDBOX_API_KEY);
assert.equal(optedIn.env.FLOW_SANDBOX_SECRET_KEY, sandboxFixture.FLOW_SANDBOX_SECRET_KEY);
assert.equal(optedIn.env.FLOW_SANDBOX_PUBLIC_URL, sandboxFixture.FLOW_SANDBOX_PUBLIC_URL);
assert.equal(optedIn.env.FLOW_API_KEY, undefined, 'production credentials remain inert');
assert.equal(checkPrivateLoader({ ...sandboxFixture, FLOW_SANDBOX_ENABLED: 'false' }).env.FLOW_SANDBOX_API_KEY, undefined);
process.stdout.write('PASS private bootstrap configuration loads database/origin keys; unknown or invalid fields fail closed; Flow remains inert.\n');
