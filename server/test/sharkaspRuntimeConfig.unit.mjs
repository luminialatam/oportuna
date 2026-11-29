import assert from 'node:assert/strict';
import { fixedEnvironment } from '../../deploy/sharkasp/sharkasp-runtime-config.mjs';

const origins = fixedEnvironment.CLIENT_ORIGIN.split(',');
assert.equal(origins[0], 'https://tailflow.pro', 'canonical email and CORS origin must be tailflow.pro');
assert.deepEqual(origins, [
  'https://tailflow.pro',
  'https://luminiadev-001-site5.ltempurl.com',
  'https://leasy.cl',
  'https://www.leasy.cl',
], 'existing origins remain allowed and both Leasy HTTPS origins are explicit');

process.stdout.write('PASS SharkASP bootstrap keeps existing origins and explicitly allows both Leasy HTTPS origins.\n');
