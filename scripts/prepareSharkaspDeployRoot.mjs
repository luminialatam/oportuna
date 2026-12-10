import assert from 'node:assert/strict';
import { cp, readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const inPlace = args.includes('--in-place');
const positional = args.filter((arg) => arg !== '--in-place');
if (positional.length > 1) {
  process.stderr.write('Uso: node scripts/prepareSharkaspDeployRoot.mjs [raiz-temporal | --in-place]\n');
  process.exit(2);
}
const siteRoot = inPlace ? repositoryRoot : resolve(positional[0] ?? '');
const repositoryBuild = siteRoot === repositoryRoot;

async function requireFile(path, label) {
  const info = await stat(path).catch(() => null);
  assert.ok(info?.isFile(), `Falta ${label}.`);
}

async function main() {
  const dist = join(siteRoot, 'dist');
  const distIndex = join(dist, 'index.html');
  const rootIndex = join(siteRoot, 'index.html');
  const webConfigPath = join(siteRoot, 'web.config');
  const bootstrapPath = join(siteRoot, 'sharkasp-bootstrap.mjs');
  const runtimeConfigSource = join(siteRoot, 'deploy', 'sharkasp', 'sharkasp-runtime-config.mjs');
  const runtimeConfigTarget = join(siteRoot, 'sharkasp-runtime-config.mjs');

  await requireFile(distIndex, 'dist/index.html compilado');
  await requireFile(join(dist, 'version.json'), 'identidad de versión de dist');
  const appIndex = join(dist, 'app', 'index.html');
  await requireFile(appIndex, 'dist/app/index.html compilado');
  await requireFile(join(dist, 'app', 'version.json'), 'identidad de versión de dist/app');
  const buildIdentity = JSON.parse(await readFile(join(dist, 'version.json'), 'utf8'));
  assert.match(buildIdentity.commit, /^[a-f0-9]{40}$/, 'la identidad debe contener un SHA Git completo.');
  assert.equal(typeof buildIdentity.dirty, 'boolean', 'la identidad debe indicar si el checkout estaba modificado.');
  const appBuildIdentity = JSON.parse(await readFile(join(dist, 'app', 'version.json'), 'utf8'));
  assert.deepEqual(appBuildIdentity, buildIdentity, 'la app y el sitio público deben pertenecer al mismo build.');
  await requireFile(join(siteRoot, 'dist-server', 'server', 'src', 'index.js'), 'servidor Node compilado');
  await requireFile(join(siteRoot, 'package.json'), 'package.json');
  await requireFile(bootstrapPath, 'sharkasp-bootstrap.mjs en la raíz');
  await requireFile(runtimeConfigSource, 'configuración de runtime SharkASP');
  await requireFile(webConfigPath, 'web.config en la raíz');

  const webConfig = await readFile(webConfigPath, 'utf8');
  assert.match(webConfig, /<add\s+name=["']httpPlatformHandler["']\s+path=["']\*["']\s+verb=["']\*["']\s+modules=["']httpPlatformHandler["']/i,
    'web.config debe enviar todas las rutas a HttpPlatformHandler.');
  assert.match(webConfig, /<httpPlatform\s+processPath=["']node["']\s+arguments=["']sharkasp-bootstrap\.mjs["']/i,
    'web.config debe iniciar el bootstrap Node de la raíz.');
  assert.match(webConfig, /name=["']PORT["']\s+value=["']%HTTP_PLATFORM_PORT%["']/i,
    'web.config debe pasar el puerto dinámico HTTP_PLATFORM_PORT.');
  assert.doesNotMatch(webConfig, /<rewrite\b/i, 'web.config no debe interceptar API ni SPA mediante reglas rewrite.');

  await cp(runtimeConfigSource, runtimeConfigTarget);
  const publicHtml = await readFile(distIndex, 'utf8');
  assert.match(publicHtml, /Leasy/i, 'la raíz debe ser el sitio público Leasy.');
  assert.doesNotMatch(publicHtml, /<div[^>]+id=["']root["']/i, 'el sitio público no debe ser el dashboard de React.');
  const publicEntries = await readdir(dist, { withFileTypes: true });
  if (!repositoryBuild) {
    for (const entry of publicEntries) {
      if (entry.name === 'app') continue;
      await cp(join(dist, entry.name), join(siteRoot, entry.name), { recursive: true, force: true });
    }
  }

  const html = repositoryBuild ? publicHtml : await readFile(rootIndex, 'utf8');
  assert.ok(html.includes(`<meta name="leasy-build-commit" content="${buildIdentity.commit}">`), 'el HTML público debe identificar su commit.');
  assert.doesNotMatch(html, /\/src\/main\.tsx|@vite\/client/i,
    'la raíz no puede conservar el index.html de desarrollo de Vite.');
  const assets = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map((match) => match[1]);
  for (const asset of assets) {
    await requireFile(join(siteRoot, asset.replace(/^\//, '')), `recurso público ${asset}`);
  }
  const appHtml = await readFile(appIndex, 'utf8');
  assert.ok(appHtml.includes(`<meta name="leasy-build-commit" content="${buildIdentity.commit}">`), 'el HTML de /app debe identificar su commit.');
  assert.match(appHtml, /<div[^>]+id=["']root["']/i, 'la ruta /app debe tener la raíz React.');
  const appAssets = [...appHtml.matchAll(/(?:src|href)=["'](\/app\/assets\/[^"']+)['"]/g)].map((match) => match[1]);
  assert.ok(appAssets.some((asset) => /\/app\/assets\/index-[A-Za-z0-9_-]+\.js(?:\?.*)?$/.test(asset)),
    'el shell de /app debe referenciar el bundle JavaScript hashed.');
  assert.ok(appAssets.some((asset) => /\/app\/assets\/index-[A-Za-z0-9_-]+\.css(?:\?.*)?$/.test(asset)),
    'el shell de /app debe referenciar el CSS hashed.');
  for (const asset of appAssets) {
    await requireFile(join(siteRoot, 'dist', asset.replace(/^\/app\//, 'app/')), `asset app ${asset}`);
  }

  process.stdout.write(`SharkASP root prepared and validated: Leasy public site at /, app shell at /app, assets and Node routing present.\n`);
}

main().catch((error) => {
  process.stderr.write(`Preparación SharkASP detenida: ${error instanceof Error ? error.message : 'error no clasificado'}\n`);
  process.exitCode = 1;
});
