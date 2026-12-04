import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const sourcePath = resolve(root, 'shared/planCatalog.json');
const outputPath = resolve(root, 'Leasy.cl/dist/plan-catalog.json');
const source = JSON.parse(await readFile(sourcePath, 'utf8'));
const expectedIds = ['crece', 'escala', 'pro'];
if (source.plans.map((plan) => plan.id).join(',') !== expectedIds.join(',')) {
  throw new Error('El catálogo compartido debe declarar Crece, Escala y Pro en ese orden.');
}
for (const plan of source.plans) {
  if (!Number.isFinite(plan.priceUf) || !Array.isArray(plan.benefits) || !plan.description) {
    throw new Error(`El plan ${plan.id} no tiene precio o beneficios válidos.`);
  }
}
await writeFile(outputPath, `${JSON.stringify(source, null, 2)}\n`, 'utf8');
console.log('Catálogo público actualizado desde shared/planCatalog.json.');
