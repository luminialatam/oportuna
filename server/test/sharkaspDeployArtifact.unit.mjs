import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { sanitizeWebDeployDiagnostic } from '../../scripts/sanitizeWebDeployDiagnostic.mjs';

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
  assert.match(workflow, /workflow_dispatch:\s*inputs:\s*diagnose_only:[\s\S]*?type:\s*boolean/, 'dispatch exposes diagnose_only');
  assert.match(workflow, /Prepare site-scoped rollback package[\s\S]*?id:\s*backup\s*if:\s*\$\{\{\s*!inputs\.diagnose_only\s*\}\}/, 'diagnose_only skips backup');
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
  assert.ok(workflow.indexOf('Revalidate final Web Deploy plan and publish only the Liciapp IIS application')
    < workflow.indexOf('Verify the public site and database'), 'production smoke tests must follow the Web Deploy publication step');
  assert.ok(workflow.indexOf('Diagnose Web Deploy sync plan before changing the artifact')
    < workflow.indexOf('Recycle the IIS Node process for this deployment'), 'the recycle marker must be added only after the initial what-if plan passes');
  assert.ok(workflow.indexOf('Recycle the IIS Node process for this deployment')
    < workflow.indexOf('Revalidate final Web Deploy plan and publish only the Liciapp IIS application'), 'the final artifact must be revalidated after adding the recycle marker');
  assert.match(workflow, /Diagnose Web Deploy sync plan before changing the artifact[\s\S]*?-whatif[\s\S]*?WEBDEPLOY_PLAN_DIAGNOSTIC=\$safeDiagnostic[\s\S]*?if \(\$planExit -ne 0\) \{ Write-Output 'Web Deploy synchronization plan failed; publication stopped\.'; exit 1 \}/,
    'a failed what-if plan must emit only a sanitized diagnostic and stop without a PowerShell stack trace');
  assert.doesNotMatch(workflow, /Write-(?:Output|Host)\s+\$plan\b/i, 'the raw Web Deploy plan must never be printed');
  const diagnosticPlan = workflow.slice(
    workflow.indexOf('Diagnose Web Deploy sync plan before changing the artifact'),
    workflow.indexOf('Recycle the IIS Node process for this deployment'),
  );
  const finalPlan = workflow.slice(
    workflow.indexOf('Revalidate final Web Deploy plan and publish only the Liciapp IIS application'),
    workflow.indexOf('Verify the public site and database'),
  );
  assert.match(diagnosticPlan, /-whatif\s+-verbose\s+2>&1/, 'initial dry-run must request verbose remote diagnostics');
  assert.match(finalPlan, /-whatif\s+-verbose\s+2>&1/, 'final dry-run must request verbose remote diagnostics');
  assert.match(diagnosticPlan, /WEBDEPLOY_PLAN_DIAGNOSTIC=\$safeDiagnostic[\s\S]*?if \(\$planExit -ne 0\)/, 'initial plan sanitizes before handling failure');
  const diagnosticOnlyBlock = diagnosticPlan.slice(
    diagnosticPlan.indexOf("if ($env:DIAGNOSE_ONLY -eq 'true')"),
    diagnosticPlan.indexOf('$planOutput = & $msdeploy'),
  );
  assert.ok(diagnosticOnlyBlock.includes('$packageOutput = & $msdeploy -verb:sync "-source:$source" "-dest:package=$temporaryPackage"'),
    'diagnostic package must be generated locally from the approved artifact');
  assert.doesNotMatch(diagnosticOnlyBlock, /-dest:iisApp=/,
    'temporary package creation must not target the remote IIS application');
  assert.equal((diagnosticOnlyBlock.match(/Name = '/g) ?? []).length, 7,
    'diagnose_only must run all seven provider/rule variants');
  for (const name of ['contentPath-base', 'contentPath-DoNotDelete', 'contentPath-skip-file', 'contentPath-skip-private-directories', 'contentPath-skip-node-modules', 'contentPath-all-skips', 'package-all-skips']) {
    assert.ok(diagnosticOnlyBlock.includes(`Name = '${name}'`), `diagnostic matrix must include ${name}`);
  }
  assert.match(diagnosticOnlyBlock, /@\('-whatif', '-verbose'\)/, 'every remote comparison must use verbose what-if');
  assert.match(diagnosticOnlyBlock, /WEBDEPLOY_CASE=\$\(\$case\.Name\); DIAGNOSTIC=\$safeCaseDiagnostic/,
    'matrix results must print only sanitized diagnostics');
  assert.doesNotMatch(diagnosticOnlyBlock, /Write-Output\s+\$caseOutput|Write-Output\s+\$plan|\$publishOutput|\$restoreOutput|started=true/,
    'diagnose_only must not publish, restore, or print raw output');
  assert.match(workflow, /Recycle the IIS Node process[\s\S]*?if:\s*\$\{\{[^\n]*!inputs\.diagnose_only/, 'diagnose_only skips marker');
  assert.match(workflow, /Revalidate final Web Deploy plan[\s\S]*?id:\s*publish\s*if:\s*\$\{\{[^\n]*!inputs\.diagnose_only/, 'diagnose_only skips publish');
  assert.match(finalPlan, /"started=true"[\s\S]*?\$publishOutput = & \$msdeploy/, 'publish-started flag precedes publish');
  assert.match(workflow, /Verify the public site and database\s+if:\s*\$\{\{\s*!inputs\.diagnose_only\s*\}\}/, 'diagnose_only skips smoke');
  assert.match(workflow, /Restore pre-deployment site[\s\S]*?if:\s*\$\{\{\s*failure\(\)\s*&&\s*steps\.backup\.outcome == 'success'\s*&&\s*steps\.publish\.outputs\.started == 'true'/, 'rollback requires publication to start');
  assert.match(workflow, /Remove temporary plaintext rollback package\s+if:\s*\$\{\{\s*always\(\)\s*&&\s*!inputs\.diagnose_only\s*\}\}/, 'diagnose_only skips cleanup');
  const redactions = ['deploy-user', 'deploy-password', 'https://private-endpoint.invalid/secret', 'private-site-name', 'C:\\runner\\_temp\\artifact', 'C:\\runner\\_temp'];
  const safeDiagnostic = sanitizeWebDeployDiagnostic({
    exitCode: 4294967295,
    redactions,
    plan: 'Error: ERROR_PROVIDER_NOT_FOUND (providerName=IisApp) at C:\\runner\\_temp\\artifact\\secrets.json; computerName=https://private-endpoint.invalid/secret,site=private-site-name,userName=deploy-user,password=deploy-password',
  });
  assert.equal(safeDiagnostic.code, 'ERROR_PROVIDER_NOT_FOUND');
  assert.equal(safeDiagnostic.provider, 'IisApp');
  assert.equal(safeDiagnostic.exitCode, 4294967295);
  const detailedDiagnostic = sanitizeWebDeployDiagnostic({
    exitCode: 1,
    redactions,
    plan: [
      'Error: An error occurred when the request was processed on the remote computer.',
      'Details: System.UnauthorizedAccessException: Access to C:\\runner\\_temp\\artifact\\secrets.json was denied.',
      'Inner exception: https://private-endpoint.invalid/secret; site=private-site-name; password=deploy-password',
    ].join('\n'),
  });
  assert.match(detailedDiagnostic.detail, /UnauthorizedAccessException.*denied/, 'inner errors must be retained');
  assert.match(detailedDiagnostic.detail, /An error occurred when the request was processed on the remote computer.*UnauthorizedAccessException.*denied/, 'outer and inner errors must be retained');
  const successfulPlanDiagnostic = sanitizeWebDeployDiagnostic({ exitCode: 0, redactions, plan: 'Info: Total changes: 3 (2 added, 0 deleted, 1 updated, 0 parameters changed)' });
  assert.match(successfulPlanDiagnostic.detail, /Total changes: 3 \(2 added, 0 deleted, 1 updated/, 'successful plan summary is sanitized');
  const detailedDiagnosticText = JSON.stringify(detailedDiagnostic);
  for (const privateValue of redactions) assert.ok(!detailedDiagnosticText.includes(privateValue), 'diagnostics must redact credentials, endpoint, site, and paths');
  assert.ok(!detailedDiagnosticText.includes('secrets.json'), 'diagnostics must redact private filenames');
  const serializedDiagnostic = JSON.stringify(safeDiagnostic);
  for (const privateValue of redactions) assert.ok(!serializedDiagnostic.includes(privateValue), 'diagnostic must redact secrets, endpoint, site, and private paths');
  assert.ok(!serializedDiagnostic.includes('secrets.json'), 'diagnostic must redact private configuration file names');
  assert.ok(!serializedDiagnostic.includes('password=') && !serializedDiagnostic.includes('userName='), 'diagnostic must redact credential fields');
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
