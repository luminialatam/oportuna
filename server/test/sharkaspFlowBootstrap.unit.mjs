import assert from 'node:assert/strict';
import { chmod, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPrivateSecrets } from '../../sharkasp-bootstrap.mjs';
import { fixedEnvironment } from '../../deploy/sharkasp/sharkasp-runtime-config.mjs';

const temp = await mkdtemp(join(tmpdir(), 'oportuna-flow-bootstrap-'));
const app = join(temp, 'site');
const privateDir = join(temp, 'private');
await mkdir(app);
await mkdir(privateDir);
const secretPath = join(privateDir, 'secrets.json');
const fixedCore = {
  APP_PUBLIC_URL: 'https://leasy.example.test',
  CLIENT_ORIGIN: 'https://leasy.example.test,https://www.leasy.example.test',
  FLOW_ENV: 'production',
  DB_HOST: 'private-db.example.test',
  DB_PORT: '3306',
  DB_NAME: 'private_app_test',
  DB_USER: 'private_app_user',
  DB_SSL_SHARKASP_COMPAT: 'true',
  DB_PASSWORD: 'db-test-value',
  MERCADOPUBLICO_TICKET: 'mp-test-value',
  SYNC_API_TOKEN: 'sync-test-value-long-enough-for-test',
};
const prodCanary = ['flow-prod-api-test-canary', 'flow-prod-secret-test-canary'];
const sandboxCanary = ['flow-sandbox-api-test-canary', 'flow-sandbox-secret-test-canary'];
const stdout = process.stdout.write;
const stderr = process.stderr.write;
let output = '';
process.stdout.write = (chunk) => { output += String(chunk); return true; };
process.stderr.write = (chunk) => { output += String(chunk); return true; };

async function loadFixture(values, runtimeConfig = fixedEnvironment) {
  await writeFile(secretPath, JSON.stringify(values), { mode: 0o600 });
  await chmod(secretPath, 0o600);
  const env = {
    ...fixedEnvironment,
    APP_PUBLIC_URL: 'https://inherited.example.invalid',
    CLIENT_ORIGIN: 'https://inherited.example.invalid',
    DB_HOST: 'inherited-db-host-canary',
    DB_PORT: '1',
    DB_NAME: 'inherited-db-name-canary',
    DB_USER: 'inherited-db-user-canary',
    DB_PASSWORD: 'inherited-db-canary',
    FLOW_ENV: 'sandbox',
    FLOW_API_KEY: 'inherited-prod-key-canary',
    FLOW_SECRET_KEY: 'inherited-prod-secret-canary',
    FLOW_SANDBOX_API_KEY: 'inherited-flow-key-canary',
    FLOW_SANDBOX_SECRET_KEY: 'inherited-flow-secret-canary',
    SMTP_PASSWORD: 'inherited-smtp-password-canary',
    SMTP_USERNAME: 'inherited-smtp-user-canary',
  };
  return { result: loadPrivateSecrets({ secretPath, root: app, env, platform: 'linux', runtimeConfig }), env };
}

try {
  const production = await loadFixture({
    ...fixedCore,
    FLOW_ENV: 'production',
    FLOW_API_KEY: prodCanary[0],
    FLOW_SECRET_KEY: prodCanary[1],
  });
  assert.deepEqual(production.result, { source: 'private_file' });
  assert.equal(production.env.FLOW_ENV, 'production');
  assert.equal(production.env.FLOW_API_KEY, prodCanary[0]);
  assert.equal(production.env.FLOW_SECRET_KEY, prodCanary[1]);
  assert.equal(production.env.FLOW_SANDBOX_API_KEY, undefined);
  assert.equal(production.env.FLOW_SANDBOX_SECRET_KEY, undefined);
  assert.equal(production.env.DB_PASSWORD, fixedCore.DB_PASSWORD);
  assert.equal(production.env.DB_HOST, fixedCore.DB_HOST);
  assert.equal(production.env.DB_PORT, fixedCore.DB_PORT);
  assert.equal(production.env.DB_NAME, fixedCore.DB_NAME);
  assert.equal(production.env.DB_USER, fixedCore.DB_USER);
  assert.equal(production.env.DB_SSL_SHARKASP_COMPAT, 'true');
  assert.equal(production.env.APP_PUBLIC_URL, fixedCore.APP_PUBLIC_URL);
  assert.equal(production.env.CLIENT_ORIGIN, fixedCore.CLIENT_ORIGIN);

  const sandboxRuntime = { ...fixedEnvironment, FLOW_ENV: 'sandbox' };
  const sandbox = await loadFixture({ ...fixedCore, FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: sandboxCanary[0], FLOW_SANDBOX_SECRET_KEY: sandboxCanary[1] }, sandboxRuntime);
  assert.deepEqual(sandbox.result, { source: 'private_file' });
  assert.equal(sandbox.env.FLOW_SANDBOX_API_KEY, sandboxCanary[0]);
  assert.equal(sandbox.env.FLOW_API_KEY, undefined);

  const partialProd = await loadFixture({ ...fixedCore, FLOW_ENV: 'production', FLOW_API_KEY: prodCanary[0] });
  assert.match(partialProd.result.error, /incompleta/);
  const missingDbValues = { ...fixedCore };
  delete missingDbValues.DB_HOST;
  const missingDb = await loadFixture(missingDbValues);
  assert.match(missingDb.result.error, /parámetros privados.*DB_HOST/);
  assert.equal(missingDb.env.DB_HOST, undefined, 'database host must not be inherited from the IIS pool');
  const missingOrigins = { ...fixedCore };
  delete missingOrigins.CLIENT_ORIGIN;
  const missingOrigin = await loadFixture(missingOrigins);
  assert.match(missingOrigin.result.error, /CLIENT_ORIGIN/);
  assert.equal(missingOrigin.env.CLIENT_ORIGIN, undefined, 'client origins must not be inherited from the IIS pool');
  const partialSandbox = await loadFixture({ ...fixedCore, FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: sandboxCanary[0] }, sandboxRuntime);
  assert.match(partialSandbox.result.error, /incompleta/);
  const mismatched = await loadFixture({ ...fixedCore, FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: sandboxCanary[0], FLOW_SANDBOX_SECRET_KEY: sandboxCanary[1] }, { ...fixedEnvironment, FLOW_ENV: 'production' });
  assert.match(mismatched.result.error, /no coincide/);
  const ambiguous = await loadFixture({ ...fixedCore, FLOW_ENV: 'production', FLOW_API_KEY: prodCanary[0], FLOW_SECRET_KEY: prodCanary[1], FLOW_SANDBOX_API_KEY: sandboxCanary[0], FLOW_SANDBOX_SECRET_KEY: sandboxCanary[1] });
  assert.match(ambiguous.result.error, /ambigua/);

  const absent = await loadFixture(fixedCore);
  assert.deepEqual(absent.result, { source: 'private_file' });
  assert.equal(absent.env.FLOW_ENV, 'production');
  assert.equal(absent.env.FLOW_API_KEY, undefined);
  assert.equal(absent.env.FLOW_SECRET_KEY, undefined);
  assert.equal(absent.env.FLOW_SANDBOX_API_KEY, undefined);
  assert.equal(absent.env.FLOW_SANDBOX_SECRET_KEY, undefined);
  const missingPrivateEnv = {
    ...fixedEnvironment,
    FLOW_ENV: 'production',
    FLOW_API_KEY: prodCanary[0],
    FLOW_SECRET_KEY: prodCanary[1],
    FLOW_SANDBOX_API_KEY: sandboxCanary[0],
    FLOW_SANDBOX_SECRET_KEY: sandboxCanary[1],
    DB_PASSWORD: 'inherited-db-canary',
    SMTP_PASSWORD: 'inherited-smtp-password-canary',
  };
  const noFile = loadPrivateSecrets({ secretPath: join(privateDir, 'absent.json'), root: app, env: missingPrivateEnv, platform: 'linux' });
  assert.match(noFile.error, /No existe el archivo privado requerido/);
  for (const name of ['FLOW_ENV','FLOW_API_KEY','FLOW_SECRET_KEY','FLOW_SANDBOX_API_KEY','FLOW_SANDBOX_SECRET_KEY','DB_PASSWORD','SMTP_PASSWORD']) {
    assert.equal(missingPrivateEnv[name], undefined, `${name} must not remain inherited when the private file is missing`);
  }
  assert.equal(output, '', 'bootstrap secret loading must not write credentials or config values to logs');
  for (const canary of [...prodCanary, ...sandboxCanary, 'inherited-prod-key-canary', 'inherited-prod-secret-canary', 'inherited-flow-key-canary', 'inherited-flow-secret-canary', 'inherited-db-host-canary', 'inherited-db-name-canary', 'inherited-db-user-canary', 'inherited-db-canary', 'inherited-smtp-password-canary']) {
    assert.equal(output.includes(canary), false);
  }
  process.stdout.write = stdout;
  process.stderr.write = stderr;
  process.stdout.write('PASS SharkASP Flow bootstrap: production and Sandbox credential pairs load only from private files; partial, mismatched, and ambiguous configuration fails closed; absent credentials stay disabled; no values are logged.\n');
} finally {
  process.stdout.write = stdout;
  process.stderr.write = stderr;
  await rm(temp, { recursive: true, force: true });
}
