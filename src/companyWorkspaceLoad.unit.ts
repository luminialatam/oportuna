import assert from 'node:assert/strict';
import { loadCompanyWorkspaceParts } from './companyWorkspaceLoad.js';

const profile = { keywords: ['diseño gráfico'] };
const catalog = { items: [{ id: 1, nombre: 'Impresión publicitaria' }] };

const bothLoaded = await loadCompanyWorkspaceParts(async () => profile, async () => catalog);
assert.deepEqual(bothLoaded.profile, { value: profile, error: null });
assert.deepEqual(bothLoaded.catalog, { value: catalog, error: null });

const catalogFailed = await loadCompanyWorkspaceParts(
  async () => profile,
  async () => { throw new Error('HTTP 502'); },
);
assert.deepEqual(catalogFailed.profile, { value: profile, error: null }, 'a catalog failure must not erase the profile');
assert.equal(catalogFailed.catalog.value, null, 'a failed catalog must not be represented as a successful empty list');
assert.match(String(catalogFailed.catalog.error), /502/);

const profileFailed = await loadCompanyWorkspaceParts(
  async () => { throw new Error('HTTP 502'); },
  async () => catalog,
);
assert.equal(profileFailed.profile.value, null, 'a failed profile must remain unavailable');
assert.match(String(profileFailed.profile.error), /502/);
assert.deepEqual(profileFailed.catalog, { value: catalog, error: null }, 'a profile failure must not erase catalog results');

console.log('PASS company workspace keeps profile and catalog results independent and distinguishes failure from empty data.');
