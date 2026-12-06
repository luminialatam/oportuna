import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const workflowRoot = resolve('.github/workflows');
const names = (await readdir(workflowRoot)).filter((name) => /\.ya?ml$/i.test(name)).sort();
if (!names.length) throw new Error('No GitHub Actions workflows were found.');

const prohibited = [
  ['literal endpoint URL', /https?:\/\/[^\s"'<>]+/i],
  ['provider host identifier', /(?:[a-z0-9-]+\.)*(?:sharkasp\.net|tailflow\.pro|site4now\.net|iisplatform\.net)\b/i],
  ['provider site identifier', /\b[a-z0-9][a-z0-9-]*-\d{3}-site\d+\b/i],
  ['absolute IIS physical path', /\b[A-Z]:\\(?:root|home|inetpub|wwwroot)(?:\\|$)/i],
];

const workflowContents = new Map();
for (const name of names) {
  const contents = await readFile(resolve(workflowRoot, name), 'utf8');
  workflowContents.set(name, contents);
  for (const [label, pattern] of prohibited) {
    if (pattern.test(contents)) {
      throw new Error(`${name}: prohibited ${label}; use protected production configuration.`);
    }
  }
}

const requiredEnvironment = [
  ['ci.yml', /environment:\s*production/],
  ['proactive-search.yml', /environment:\s*production/],
  ['sharkasp-bootstrap-repair.yml', /environment:\s*production/],
  ['sharkasp-liciapp-preflight.yml', /environment:\s*production/],
];
for (const [name, pattern] of requiredEnvironment) {
  const contents = workflowContents.get(name);
  if (!contents || !pattern.test(contents)) {
    throw new Error(`${name}: production environment binding is missing.`);
  }
}

for (const name of ['sharkasp-bootstrap-repair.yml', 'sharkasp-liciapp-preflight.yml']) {
  const contents = workflowContents.get(name);
  for (const variable of [
    'SHARKASP_WEBDEPLOY_ENDPOINT',
    'SHARKASP_IIS_SITE_NAME',
  ]) {
    if (!contents.includes(`secrets.${variable}`)) {
      throw new Error(`${name}: protected variable reference ${variable} is missing.`);
    }
  }
}

const proactive = workflowContents.get('proactive-search.yml');
for (const variable of ['SYNC_API_TOKEN', 'SHARKASP_PROACTIVE_SEARCH_ENDPOINT']) {
  if (!proactive?.includes(`secrets.${variable}`)) {
    throw new Error(`proactive-search.yml: protected variable reference ${variable} is missing.`);
  }
}

for (const name of ['sharkasp-bootstrap-repair.yml', 'sharkasp-liciapp-preflight.yml']) {
  const contents = workflowContents.get(name);
  if (!contents?.includes('Missing protected production variable(s):')
    || !/\$missing(?:Protected|Target) -join/.test(contents)) {
    throw new Error(`${name}: missing settings must fail closed and report names only.`);
  }
}
if (!workflowContents.get('proactive-search.yml')?.includes('Missing protected production variable: $name')) {
  throw new Error('proactive-search.yml: missing settings must fail closed and report names only.');
}

for (const [name, contents] of workflowContents) {
  const lines = contents.split(/\r?\n/);
  for (const line of lines) {
    if (/\b(?:Write-Output|Write-Host|echo|printf)\b/i.test(line)
      && /\$(?:env:)?(?:SHARKASP_[A-Z0-9_]+|LEASY_PUBLIC_BASE_URL|SYNC_API_TOKEN|endpoint|siteRoot|actualPath|site|url)\b/i.test(line)) {
      throw new Error(`${name}: a protected deployment value is printed.`);
    }
  }
}

console.log(`Workflow secret hygiene passed for ${names.length} workflow files.`);
