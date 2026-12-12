import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function readGitValue(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

export function resolveBuildIdentity({ env = process.env, gitSha = readGitValue(['rev-parse', 'HEAD']), gitStatus = readGitValue(['status', '--porcelain', '--untracked-files=all']) } = {}) {
  const commit = (env.GITHUB_SHA || gitSha || '').trim();
  if (!/^[a-f0-9]{40}$/i.test(commit)) {
    throw new Error('No se pudo determinar un commit Git válido para identificar el build.');
  }
  return {
    commit: commit.toLowerCase(),
    dirty: env.GITHUB_SHA ? false : Boolean(gitStatus),
  };
}

export async function writeBuildIdentity(outputRoot, identity = resolveBuildIdentity()) {
  const json = `${JSON.stringify(identity, null, 2)}\n`;
  for (const relativeDirectory of ['', 'app']) {
    const directory = resolve(outputRoot, relativeDirectory);
    await mkdir(directory, { recursive: true });
    await writeFile(resolve(directory, 'version.json'), json, 'utf8');
    const indexPath = resolve(directory, 'index.html');
    const html = await (await import('node:fs/promises')).readFile(indexPath, 'utf8');
    if (!/<head\b[^>]*>/i.test(html)) throw new Error(`No se encontró <head> en ${relativeDirectory || 'index.html'}.`);
    const versionMeta = `<meta name="leasy-build-commit" content="${identity.commit}"><meta name="leasy-build-dirty" content="${identity.dirty ? 'true' : 'false'}">`;
    const updated = html.replace(/<head\b[^>]*>/i, (head) => `${head}${versionMeta}`);
    await writeFile(indexPath, updated, 'utf8');
  }
  return identity;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const outputRoot = resolve(process.argv[2] || 'dist');
  const identity = await writeBuildIdentity(outputRoot);
  process.stdout.write(`Build identity written: ${identity.commit} (dirty=${identity.dirty})\n`);
}
