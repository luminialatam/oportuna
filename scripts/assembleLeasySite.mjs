import { cp, mkdir, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { writeBuildIdentity } from './writeBuildIdentity.mjs';

const root = process.cwd();
const publicDirectory = resolve(root, 'Leasy.cl/dist');
const outputDirectory = resolve(root, 'dist');

// Keep the public marketing pages reproducible from their reviewed source.
await import('./buildLeasyPublicSite.mjs');

await mkdir(outputDirectory, { recursive: true });
const publicEntries = await readdir(publicDirectory, { withFileTypes: true });
for (const entry of publicEntries) {
  if (entry.name === 'app') continue;
  await cp(resolve(publicDirectory, entry.name), resolve(outputDirectory, entry.name), { recursive: true, force: true });
}

const appIndex = resolve(outputDirectory, 'app/index.html');
try {
  await (await import('node:fs/promises')).access(appIndex);
} catch {
  throw new Error('Falta dist/app/index.html después de compilar Vite con base /app/.');
}

const identity = await writeBuildIdentity(outputDirectory);

console.log(`Sitio Leasy ensamblado en dist/ y aplicación en dist/app/. Build ${identity.commit} (dirty=${identity.dirty}).`);
