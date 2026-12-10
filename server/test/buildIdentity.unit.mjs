import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveBuildIdentity, writeBuildIdentity } from '../../scripts/writeBuildIdentity.mjs';

const commit = 'a'.repeat(40);
assert.deepEqual(resolveBuildIdentity({ env: { GITHUB_SHA: commit }, gitSha: 'b'.repeat(40), gitStatus: 'dirty' }), { commit, dirty: false }, 'CI identity uses only the provided full SHA and clean source marker');
assert.deepEqual(resolveBuildIdentity({ env: {}, gitSha: 'c'.repeat(40), gitStatus: ' M src/App.tsx' }), { commit: 'c'.repeat(40), dirty: true });
assert.throws(() => resolveBuildIdentity({ env: {}, gitSha: '', gitStatus: '' }), /commit Git válido/);

const root = await mkdtemp(join(tmpdir(), 'leasy-build-identity-'));
try {
  await writeFile(join(root, 'index.html'), '<!doctype html><html><head></head><body>public</body></html>');
  await mkdir(join(root, 'app'));
  await writeFile(join(root, 'app', 'index.html'), '<!doctype html><html><head></head><body>app</body></html>');
  await writeBuildIdentity(root, { commit, dirty: false });
  for (const directory of [root, join(root, 'app')]) {
    const identity = JSON.parse(await readFile(join(directory, 'version.json'), 'utf8'));
    const html = await readFile(join(directory, 'index.html'), 'utf8');
    assert.deepEqual(identity, { commit, dirty: false });
    assert.ok(html.includes(`<meta name="leasy-build-commit" content="${commit}">`));
    assert.ok(html.includes('<meta name="leasy-build-dirty" content="false">'));
  }
} finally {
  await rm(root, { recursive: true, force: true });
}

console.log('PASS build identity records full commit, dirty state, and matching public/app HTML manifests.');

if (process.argv[2]) {
  const artifactRoot = process.argv[2];
  const rootIdentity = JSON.parse(await readFile(join(artifactRoot, 'version.json'), 'utf8'));
  const appIdentity = JSON.parse(await readFile(join(artifactRoot, 'app', 'version.json'), 'utf8'));
  assert.deepEqual(appIdentity, rootIdentity, 'public and app artifact versions must match');
  if (process.env.GITHUB_SHA) {
    assert.equal(rootIdentity.commit, process.env.GITHUB_SHA.toLowerCase(), 'artifact must identify the checked out GitHub commit');
    assert.equal(rootIdentity.dirty, false, 'CI package must be built from a clean checkout');
  }
  for (const [directory, identity] of [[artifactRoot, rootIdentity], [join(artifactRoot, 'app'), appIdentity]]) {
    const html = await readFile(join(directory, 'index.html'), 'utf8');
    assert.ok(html.includes(`<meta name="leasy-build-commit" content="${identity.commit}">`));
  }
  console.log(`PASS artifact manifests identify ${rootIdentity.commit} (dirty=${rootIdentity.dirty}).`);
}
