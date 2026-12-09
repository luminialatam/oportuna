import assert from 'node:assert/strict';
import { isConfiguredOrigin, loadRuntimeConfig } from '../src/runtimeConfig.js';
import { createMysqlTlsOptions } from '../src/mysqlTlsConfig.js';
import { MemoryRateLimitStore } from '../src/memoryRateLimitStore.js';

const local = loadRuntimeConfig({ APP_ENV: 'development', PORT: '4000' } as NodeJS.ProcessEnv);
assert.equal(local.host, '127.0.0.1');
assert.equal(local.trustProxyHops, 0);
assert.equal(local.secureCookies, false);
assert.equal(local.sharedRateLimits, false);
const iisPort = loadRuntimeConfig({ APP_ENV: 'development', HTTP_PLATFORM_PORT: '49127' } as NodeJS.ProcessEnv);
assert.equal(iisPort.port, 49127);
const iisHost = loadRuntimeConfig({ APP_ENV: 'production', NODE_ENV: 'production', PROCESS_ROLE: 'web', HTTP_PLATFORM_PORT: '49127',
  CLIENT_ORIGIN: 'https://example.test', TRUST_PROXY_HOPS: '1', DB_HOST: '127.0.0.1', DB_USER: 'qa', DB_PASSWORD: 'qa-only',
  DB_NAME: 'qa', DB_SSL: 'true', MERCADOPUBLICO_TICKET: 'qa-only', SYNC_API_TOKEN: 'x'.repeat(32),
} as NodeJS.ProcessEnv);
assert.equal(iisHost.host, '127.0.0.1');

const sharkAspProductionTls = {
  APP_ENV: 'production', NODE_ENV: 'production', PROCESS_ROLE: 'web', PORT: '4000',
  CLIENT_ORIGIN: 'https://leasy.cl,https://www.leasy.cl,https://tailflow.pro,https://www.tailflow.pro,https://luminiadev-001-site5.ltempurl.com', TRUST_PROXY_HOPS: '1',
  DB_HOST: 'mysql1002.site4now.net', DB_PORT: '3306', DB_USER: 'ac9392_licitapp',
  DB_PASSWORD: 'qa-only', DB_NAME: 'db_ac9392_licitapp', DB_SSL: 'true',
  DB_SSL_MODE: 'SHARKASP_INTERNAL_TRUST', DB_SSL_SHARKASP_COMPAT: 'true',
  MERCADOPUBLICO_TICKET: 'qa-only', SYNC_API_TOKEN: 'x'.repeat(32),
} as NodeJS.ProcessEnv;
assert.equal(loadRuntimeConfig(sharkAspProductionTls).appEnv, 'production');
const leasyRuntime = loadRuntimeConfig({ ...sharkAspProductionTls, CLIENT_ORIGIN: 'https://tailflow.pro,https://leasy.cl,https://www.leasy.cl' } as NodeJS.ProcessEnv);
assert.equal(isConfiguredOrigin('https://leasy.cl', leasyRuntime.allowedOrigins), true, 'login origin from leasy.cl is accepted');
assert.equal(isConfiguredOrigin('https://www.leasy.cl', leasyRuntime.allowedOrigins), true, 'login origin from www.leasy.cl is accepted');
assert.equal(isConfiguredOrigin('https://tailflow.pro', leasyRuntime.allowedOrigins), true, 'existing canonical origin remains accepted');
assert.equal(isConfiguredOrigin('https://attacker.example', leasyRuntime.allowedOrigins), false, 'unconfigured origins remain rejected');
assert.equal(isConfiguredOrigin(undefined, leasyRuntime.allowedOrigins), false, 'origin validation still requires an explicit origin');
assert.deepEqual(loadRuntimeConfig(sharkAspProductionTls).allowedOrigins, [
  'https://leasy.cl', 'https://www.leasy.cl', 'https://tailflow.pro', 'https://www.tailflow.pro', 'https://luminiadev-001-site5.ltempurl.com',
]);
const sharkAspStagingAll = { ...sharkAspProductionTls, APP_ENV: 'staging', PROCESS_ROLE: 'all', DB_SSL_MODE: 'SHARKASP_STAGING_COMPAT', SYNC_SCHEDULER_ENABLED: 'true' } as NodeJS.ProcessEnv;
assert.equal(loadRuntimeConfig(sharkAspStagingAll).processRole, 'all');
const stagingCombinedEnrichment = loadRuntimeConfig({ ...sharkAspStagingAll, ENRICHMENT_WORKER_ENABLED: 'true' } as NodeJS.ProcessEnv);
assert.equal(stagingCombinedEnrichment.enrichmentWorkerEnabled, true, 'the staging combined process can run the bounded enrichment worker');
assert.throws(() => loadRuntimeConfig({ ...sharkAspProductionTls, PROCESS_ROLE: 'web', ENRICHMENT_WORKER_ENABLED: 'true' } as NodeJS.ProcessEnv), /ENRICHMENT_WORKER_ENABLED solo puede activarse/);
assert.throws(() => loadRuntimeConfig({ ...sharkAspProductionTls, PROCESS_ROLE: 'all', DB_SSL_MODE: 'VERIFY_IDENTITY', DB_SSL_SHARKASP_COMPAT: 'false' } as NodeJS.ProcessEnv), /PROCESS_ROLE=all solo se permite en staging/);
assert.deepEqual(createMysqlTlsOptions(sharkAspProductionTls), { rejectUnauthorized: false, verifyIdentity: false });
assert.throws(() => loadRuntimeConfig({
  ...sharkAspProductionTls, DB_HOST: 'other.example',
} as NodeJS.ProcessEnv), /limitado al servidor MySQL/);
assert.throws(() => createMysqlTlsOptions({
  ...sharkAspProductionTls, DB_NAME: 'other',
} as NodeJS.ProcessEnv), /limitado al host, esquema, usuario/);

assert.throws(() => loadRuntimeConfig({ APP_ENV: 'production' } as NodeJS.ProcessEnv), /Faltan variables obligatorias/);
assert.throws(() => loadRuntimeConfig({ APP_ENV: 'development', CLIENT_ORIGIN: '*' } as NodeJS.ProcessEnv), /no se admite/);
assert.throws(() => loadRuntimeConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv), /no se permite asumir desarrollo/);
assert.throws(() => loadRuntimeConfig({ APP_ENV: 'development', NODE_ENV: 'production' } as NodeJS.ProcessEnv), /no es válido/);
const production = loadRuntimeConfig({
  APP_ENV: 'staging', NODE_ENV: 'production', PROCESS_ROLE: 'web', HOST: '0.0.0.0', PORT: '4000',
  CLIENT_ORIGIN: 'https://staging.example.test', TRUST_PROXY_HOPS: '1', DB_HOST: 'db.internal', DB_USER: 'oportuna',
  DB_PASSWORD: 'placeholder-only', DB_NAME: 'oportuna', DB_SSL: 'true', MERCADOPUBLICO_TICKET: 'placeholder-only',
  SYNC_API_TOKEN: 'x'.repeat(32), ENRICHMENT_WORKER_ENABLED: 'false', SYNC_SCHEDULER_ENABLED: 'false', ALERT_SCHEDULER_ENABLED: 'false',
} as NodeJS.ProcessEnv);
assert.equal(production.secureCookies, true);
assert.equal(production.sharedRateLimits, true);
assert.equal(production.processRole, 'web');
const railpack = loadRuntimeConfig({
  APP_ENV: 'production', NODE_ENV: 'production', PROCESS_ROLE: 'web', PORT: '49128',
  CLIENT_ORIGIN: 'https://example.test', TRUST_PROXY_HOPS: '1', DB_HOST: '127.0.0.1', DB_USER: 'qa', DB_PASSWORD: 'qa-only',
  DB_NAME: 'qa', DB_SSL: 'true', MERCADOPUBLICO_TICKET: 'qa-only', SYNC_API_TOKEN: 'x'.repeat(32),
} as NodeJS.ProcessEnv);
assert.equal(railpack.port, 49128);
assert.equal(railpack.host, '0.0.0.0');
assert.throws(() => loadRuntimeConfig({
  APP_ENV: 'production', NODE_ENV: 'production', PROCESS_ROLE: 'web', HOST: '0.0.0.0', PORT: '4000',
  CLIENT_ORIGIN: 'https://app.example.test', TRUST_PROXY_HOPS: '1', DB_HOST: 'db.internal', DB_USER: 'oportuna',
  DB_PASSWORD: 'placeholder-only', DB_NAME: 'oportuna', DB_SSL: 'true', MERCADOPUBLICO_TICKET: 'placeholder-only',
  SYNC_API_TOKEN: 'x'.repeat(32), SYNC_SCHEDULER_ENABLED: 'true',
} as NodeJS.ProcessEnv), /solo puede activarse en PROCESS_ROLE=sync-worker/);

const store = new MemoryRateLimitStore();
const now = 1_800_000_000_000;
assert.equal((await store.consume('test', 2, 60_000, now)).allowed, true);
assert.equal((await store.consume('test', 2, 60_000, now + 1)).allowed, true);
const blocked = await store.consume('test', 2, 60_000, now + 2);
assert.equal(blocked.allowed, false);
assert.ok(blocked.retryAfterSeconds > 0);
assert.equal((await store.consume('test', 2, 60_000, now + 60_000)).allowed, true);

console.log('PASS runtime config, secure proxy defaults and rate-limit store behavior.');
