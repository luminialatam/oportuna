import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const site = await mkdtemp(join(tmpdir(), 'oportuna-sharkasp-artifact-'));
try {
  await cp(join(root, 'dist'), join(site, 'dist'), { recursive: true });
  await cp(join(root, 'dist-server'), join(site, 'dist-server'), { recursive: true });
  await cp(join(root, 'web.config'), join(site, 'web.config'));
  await cp(join(root, 'sharkasp-bootstrap.mjs'), join(site, 'sharkasp-bootstrap.mjs'));
  await mkdir(join(site, 'deploy', 'sharkasp'), { recursive: true });
  await cp(join(root, 'deploy', 'sharkasp', 'sharkasp-runtime-config.mjs'), join(site, 'deploy', 'sharkasp', 'sharkasp-runtime-config.mjs'));
  await cp(join(root, 'package.json'), join(site, 'package.json'));
  await writeFile(join(site, 'index.html'), '<script type="module" src="/src/main.tsx"></script>\n');
  await mkdir(join(site, 'assets'));
  await writeFile(join(site, 'assets', 'stale.txt'), 'must not satisfy current build');

  const result = spawnSync(process.execPath, [join(root, 'scripts/prepareSharkaspDeployRoot.mjs'), site], {
    cwd: root, encoding: 'utf8',
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);

  const html = await readFile(join(site, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /\/src\/main\.tsx|@vite\/client/);
  assert.match(html, /Leasy/i);
  assert.doesNotMatch(html, /<div[^>]+id=["']root["']/i);
  assert.match(html, /leasy-global\.js/);
  const appHtml = await readFile(join(site, 'dist', 'app', 'index.html'), 'utf8');
  assert.match(appHtml, /<div[^>]+id=["']root["']/i);
  assert.match(appHtml, /\/app\/assets\/index-[A-Za-z0-9_-]+\.js/);
  assert.match(appHtml, /\/app\/assets\/index-[A-Za-z0-9_-]+\.css/);
  const config = await readFile(join(site, 'web.config'), 'utf8');
  assert.match(config, /arguments="sharkasp-bootstrap\.mjs"/);
  assert.match(config, /value="%HTTP_PLATFORM_PORT%"/);
  assert.doesNotMatch(config, /<rewrite\b/i);
  const workflow = await readFile(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(workflow, /environment:\s*production/);
  assert.doesNotMatch(workflow, /MsDeploy\.axd|\?site=|FTP-Deploy-Action|FTP_SERVER|FTP_USERNAME|FTP_PASSWORD/i, 'production deployment must use protected Web Deploy configuration');
  assert.doesNotMatch(workflow, /smoke-test\.mjs\s+https?:\/\//i, 'production smoke URL must come from protected configuration');
  assert.doesNotMatch(workflow, /\b[a-z0-9]+-\d+-site\d+\b/i, 'host-specific site names must not be committed in the public workflow');
  assert.doesNotMatch(workflow, /server-dir:\s*\/(?!\s|\s*$)[^\s]+/i, 'FTP deployment paths must not be committed in the public workflow');
  for (const name of ['SHARKASP_WEBDEPLOY_ENDPOINT', 'SHARKASP_IIS_SITE_NAME', 'LEASY_PUBLIC_BASE_URL']) {
    assert.ok(workflow.includes(`secrets.${name}`), `${name} must be read from the protected production environment`);
  }
  assert.match(workflow, /\$source = "contentPath=\$publishRoot"[\s\S]*?\$destination = "iisApp=\$env:SHARKASP_IIS_SITE_NAME,\$auth"/,
    'Web Deploy must sync the approved package only to the protected Liciapp IIS application');
  assert.match(workflow, /-enableRule:DoNotDeleteRule[\s\S]*?-whatif/,
    'Web Deploy must validate a no-deletion synchronization plan before writing');
  assert.match(workflow, /\$summary = \[regex\]::Match\(\$plan,[\s\S]*?DELETIONS=0/,
    'Web Deploy must reject plans without a validated zero-deletion summary');
  assert.ok(workflow.includes('secrets')
    && workflow.includes('$skipPrivate = "-skip:objectName=filePath,absolutePath=$privatePathPattern"')
    && workflow.includes('$skipPrivateDirectories =')
    && workflow.includes("$skipNodeModules = '-skip:objectName=dirPath,absolutePath=(?i)"),
  'Web Deploy must exclude private server configuration and preserve installed node_modules');
  assert.ok(workflow.indexOf('Validate Web Deploy sync plan and publish only the Liciapp IIS application')
    < workflow.indexOf('Verify the public site and database'), 'production smoke tests must follow the Web Deploy publication step');
  const missingSmokeOrigin = spawnSync(process.execPath, [join(root, 'deploy', 'sharkasp', 'smoke-test.mjs')], { encoding: 'utf8' });
  assert.equal(missingSmokeOrigin.status, 2, 'production smoke test must fail closed without its protected URL');
  assert.equal(missingSmokeOrigin.stderr.trim(), 'Falta la variable protegida LEASY_PUBLIC_BASE_URL.', 'missing smoke URL must report only its protected variable name');
  const publicRuntimePaths = [
    join(site, 'sharkasp-runtime-config.mjs'),
    join(site, 'deploy', 'sharkasp', 'sharkasp-runtime-config.mjs'),
  ];
  for (const path of publicRuntimePaths) {
    const publicRuntime = await readFile(path, 'utf8');
    assert.match(publicRuntime, /PROCESS_ROLE:\s*'all'/);
    assert.doesNotMatch(publicRuntime, /https?:\/\//i, 'public runtime config and deployment artifact must not contain literal origins or internal domains');
    assert.doesNotMatch(publicRuntime, /\b[a-z0-9]+-\d+-site\d+\b/i, 'public runtime config and deployment artifact must not contain provider site identifiers');
    assert.doesNotMatch(publicRuntime, /\b(?:APP_PUBLIC_URL|CLIENT_ORIGIN|FLOW_ENV)\s*:/, 'runtime endpoints and Flow environment must load from protected server configuration');
    assert.match(publicRuntime, /FLOW_PRODUCTION_ACTIONS_ENABLED:\s*'false'/, 'production billing actions must remain disabled');
  }
  const privateRuntimeKeys = /\bDB_(?:HOST|PORT|NAME|USER)\s*:/;
  assert.doesNotMatch(await readFile(publicRuntimePaths[0], 'utf8'), privateRuntimeKeys, 'public deployment artifact must not contain private database connection metadata');
  assert.doesNotMatch(await readFile(join(site, 'deploy', 'sharkasp', 'sharkasp-runtime-config.mjs'), 'utf8'), privateRuntimeKeys, 'deploy source must not publish private database connection metadata');
  const privateDatabaseHostnames = /\bmysql\d+\.[a-z0-9.-]+\b/i;
  const providerSiteIdentifiers = /\b[a-z0-9]+-\d+-site\d+\b/i;
  for (const file of ['runtimeConfig.js', 'mysqlTlsConfig.js']) {
    const compiled = await readFile(join(site, 'dist-server', 'server', 'src', file), 'utf8');
    assert.doesNotMatch(compiled, privateDatabaseHostnames, `${file} must not embed private database hostnames`);
    assert.doesNotMatch(compiled, providerSiteIdentifiers, `${file} must not embed provider site identifiers`);
  }
  const privateHostPatterns = [
    /tailflow\.pro/i,
    /ltempurl/i,
    /site4now/i,
    /\bmysql\d+\.[a-z0-9.-]+\b/i,
    providerSiteIdentifiers,
  ];
  async function scanTextFiles(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await scanTextFiles(path);
      else if (/\.(?:html|js|mjs|cjs|css|json|xml|txt|map)$/i.test(entry.name)) {
        const contents = await readFile(path, 'utf8');
        for (const pattern of privateHostPatterns) {
          assert.doesNotMatch(contents, pattern, `Deployment artifact file ${path.slice(site.length + 1)} contains an internal host or provider identifier`);
        }
      }
    }
  }
  await scanTextFiles(site);
  console.log('PASS SharkASP deploy artifact: public Leasy root, app shell under /app/assets, public resources, and IIS Node routing verified.');
} finally {
  await rm(site, { recursive: true, force: true });
}
