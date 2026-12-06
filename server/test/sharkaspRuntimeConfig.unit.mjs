import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixedEnvironment } from '../../deploy/sharkasp/sharkasp-runtime-config.mjs';

const publicRuntime = readFileSync(new URL('../../deploy/sharkasp/sharkasp-runtime-config.mjs', import.meta.url), 'utf8');
assert.equal(Object.hasOwn(fixedEnvironment, 'APP_PUBLIC_URL'), false, 'public URL must be loaded from the private server store');
assert.equal(Object.hasOwn(fixedEnvironment, 'CLIENT_ORIGIN'), false, 'allowed origins must be loaded from the private server store');
assert.equal(Object.hasOwn(fixedEnvironment, 'FLOW_ENV'), false, 'Flow environment must be loaded from private configuration');
assert.doesNotMatch(publicRuntime, /https?:\/\//i, 'public runtime config must not contain literal domains or origins');
assert.doesNotMatch(publicRuntime, /\b[a-z0-9]+-\d+-site\d+\b/i, 'public runtime config must not contain provider site identifiers');
assert.equal(fixedEnvironment.FLOW_PRODUCTION_ACTIONS_ENABLED, 'false');
for (const name of ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER']) assert.equal(Object.hasOwn(fixedEnvironment, name), false, `${name} must load only from the private server store`);
assert.equal(Object.hasOwn(fixedEnvironment, 'DB_SSL_SHARKASP_COMPAT'), false, 'TLS compatibility opt-in must load only from the private server store');

process.stdout.write('PASS SharkASP public runtime has no internal origins or provider identifiers; private deployment settings remain required.\n');
