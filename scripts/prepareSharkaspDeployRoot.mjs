import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, stat } from 'node:fs/promises';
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

async function requireFile(path, label) {
  const info = await stat(path).catch(() => null);
  assert.ok(info?.isFile(), `Falta ${label}.`);
}

async function main() {
  const dist = join(siteRoot, 'dist');
  const publicIndex = join(dist, 'index.html');
  const appIndex = join(dist, 'app', 'index.html');
  const rootIndex = join(siteRoot, 'index.html');
  const webConfigPath = join(siteRoot, 'web.config');
  const bootstrapPath = join(siteRoot, 'sharkasp-bootstrap.mjs');
  const runtimeConfigSource = join(siteRoot, 'deploy', 'sharkasp', 'sharkasp-runtime-config.mjs');
  const runtimeConfigTarget = join(siteRoot, 'sharkasp-runtime-config.mjs');

  await requireFile(publicIndex, 'dist/index.html del sitio público');
  await requireFile(appIndex, 'dist/app/index.html de la app');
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

  const protectedRootEntries = new Set([
    'app', 'dist', 'dist-server', 'node_modules', 'deploy', '.env', 'secrets.json',
    'package.json', 'package-lock.json', 'web.config', 'sharkasp-bootstrap.mjs',
    'sharkasp-runtime-config.mjs',
  ]);
  for (const entry of await readdir(dist, { withFileTypes: true })) {
    if (protectedRootEntries.has(entry.name)) continue;
    await cp(join(dist, entry.name), join(siteRoot, entry.name), { recursive: true, force: true });
  }
  await cp(runtimeConfigSource, runtimeConfigTarget);
  await cp(publicIndex, rootIndex);

  const html = await readFile(rootIndex, 'utf8');
  assert.doesNotMatch(html, /\/src\/main\.tsx|@vite\/client/i,
    'la raíz no puede conservar el index.html de desarrollo de Vite.');
  assert.match(html, /(?:Leasy|leasy)/i, 'la raíz debe corresponder al sitio público Leasy.');
  const publicResources = [...html.matchAll(/<(?:script|link|img)[^>]+(?:src|href)=["']([^"']+)["'][^>]*>/gi)]
    .map((match) => match[1])
    .filter((asset) => !/^(?:[a-z]+:|\/\/|#)/i.test(asset));
  assert.ok(publicResources.length > 0, 'el sitio público debe referenciar recursos locales.');
  for (const resource of publicResources) {
    const localPath = resource.split(/[?#]/, 1)[0].replace(/^\//, '');
    await requireFile(join(siteRoot, localPath), `recurso público ${resource}`);
  }

  const appHtml = await readFile(appIndex, 'utf8');
  assert.match(appHtml, /<div[^>]+id=["']root["']/i, 'la app debe incluir su punto de montaje React.');
  const appAssets = [...appHtml.matchAll(/(?:src|href)=["'](\/app\/assets\/[^"']+)["']/g)].map((match) => match[1]);
  assert.ok(appAssets.some((asset) => /^\/app\/assets\/index-[A-Za-z0-9_-]+\.js(?:\?.*)?$/.test(asset)),
    'la app debe referenciar su bundle JavaScript bajo /app/assets.');
  assert.ok(appAssets.some((asset) => /^\/app\/assets\/index-[A-Za-z0-9_-]+\.css(?:\?.*)?$/.test(asset)),
    'la app debe referenciar su CSS bajo /app/assets.');
  for (const asset of appAssets) {
    await requireFile(join(siteRoot, 'dist', asset.replace(/^\//, '')), `asset de app ${asset}`);
  }

  process.stdout.write(`SharkASP root prepared and validated: public site resources=${publicResources.length}; app index -> ${appAssets.filter((asset) => asset.endsWith('.js'))[0]}; app assets and Node routing present.\n`);
}

main().catch((error) => {
  process.stderr.write(`Preparación SharkASP detenida: ${error instanceof Error ? error.message : 'error no clasificado'}\n`);
  process.exitCode = 1;
});
