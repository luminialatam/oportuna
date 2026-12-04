import assert from 'node:assert/strict';
import { billingProviderConfigured } from '../src/billingService.js';
import pool from '../src/db.js';

assert.equal(billingProviderConfigured({ FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: 'key', FLOW_SANDBOX_SECRET_KEY: 'secret', APP_PUBLIC_URL: 'https://leasy.cl' } as NodeJS.ProcessEnv), true);
assert.equal(billingProviderConfigured({ FLOW_ENV: 'production', FLOW_SANDBOX_API_KEY: 'key', FLOW_SANDBOX_SECRET_KEY: 'secret', APP_PUBLIC_URL: 'https://leasy.cl' } as NodeJS.ProcessEnv), false);
assert.equal(billingProviderConfigured({ FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: 'key', APP_PUBLIC_URL: 'https://leasy.cl' } as NodeJS.ProcessEnv), false);
assert.equal(billingProviderConfigured({ FLOW_ENV: 'sandbox', FLOW_SANDBOX_API_KEY: 'key', FLOW_SANDBOX_SECRET_KEY: 'secret', APP_PUBLIC_URL: 'http://leasy.cl' } as NodeJS.ProcessEnv), false);
process.stdout.write('Billing actions require sandbox credentials and an HTTPS public origin; no Flow request was made.\n');
await pool.end();
