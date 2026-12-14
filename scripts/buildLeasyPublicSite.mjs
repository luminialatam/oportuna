import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const source = JSON.parse(await readFile(resolve(root, 'shared/planCatalog.json'), 'utf8'));
const expectedIds = ['crece', 'escala', 'pro'];
if (source.plans.map((plan) => plan.id).join(',') !== expectedIds.join(',')) {
  throw new Error('El catálogo compartido debe declarar Crece, Escala y Pro en ese orden.');
}
for (const plan of source.plans) {
  if (!Number.isFinite(plan.priceUf) || !Array.isArray(plan.benefits) || !plan.description) {
    throw new Error('El plan ' + plan.id + ' no tiene precio o beneficios válidos.');
  }
}

// Publica el catálogo vigente sin exponer el mapa interno de planes legados.
const publicCatalog = {
  currency: source.currency,
  billingPeriod: source.billingPeriod,
  vatRate: source.vatRate,
  trialDays: source.trialDays,
  plans: source.plans,
};
await writeFile(resolve(root, 'Leasy.cl/dist/plan-catalog.json'), JSON.stringify(publicCatalog, null, 2) + '\n', 'utf8');
console.log('Catálogo público sincronizado desde shared/planCatalog.json.');
await import('./buildLeasyNewsArticles.mjs');
