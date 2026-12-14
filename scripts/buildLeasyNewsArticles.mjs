import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const resourcePath = resolve(root, 'Leasy.cl/dist/recursos/index.html');
const resourceHtml = await readFile(resourcePath, 'utf8');
const articles = [
  {
    slug: 'alertas-conflictos-interes-enero-2026',
    date: '2026-01-21', dateLabel: '21 de enero de 2026', category: 'Integridad y datos',
    title: 'ChileCompra alerta riesgos de potenciales conflictos de interés por $3.452 millones',
    summary: 'Un cruce de datos identificó riesgos en 1.131 órdenes de compra, asociadas a 287 proveedores. ChileCompra informó alertas a 153 entidades. Son señales que deben revisarse; no equivalen por sí solas a una infracción confirmada.',
    providerNote: 'Para proveedores, la noticia recuerda la importancia de mantener transparentes y actualizados los antecedentes societarios y las declaraciones exigidas en cada proceso.',
    source: 'https://www.chilecompra.cl/2026/01/chilecompra-detecta-potenciales-conflictos-de-interes-por-3-452-millones-tras-cruce-de-datos-masivo/',
    image: '/assets/news/conflictos.png', imageAlt: 'Imagen de la publicación oficial de ChileCompra sobre el cruce de datos y conflictos de interés.',
  },
  {
    slug: 'directiva-44-inteligencia-artificial',
    date: '2026-03-13', dateLabel: '13 de marzo de 2026', category: 'Tecnología y datos',
    title: 'Nueva Directiva 44/2026 orienta compras públicas que incorporan inteligencia artificial',
    summary: 'ChileCompra actualizó sus recomendaciones para contratar proyectos de ciencia de datos e inteligencia artificial. La directiva aborda planificación, protección de datos, sesgos, ciberseguridad y explicabilidad de decisiones automatizadas.',
    providerNote: 'Si tu empresa ofrece estas soluciones, revisa cómo las bases describen el uso de datos, los controles de seguridad y la posibilidad de auditar o explicar resultados.',
    source: 'https://www.chilecompra.cl/2026/03/chilecompra-actualiza-directiva-para-la-contratacion-de-proyectos-de-ciencia-de-datos-e-inteligencia-artificial/',
    image: '/assets/news/inteligencia-artificial.png', imageAlt: 'Imagen de apoyo publicada por ChileCompra en su nota sobre ciencia de datos e inteligencia artificial.',
  },
  {
    slug: 'observatorio-informes-contraloria-septiembre-2026',
    date: '2026-09-29', dateLabel: '29 de septiembre de 2026', category: 'Observatorio',
    title: 'Observatorio deriva 56 informes de potenciales irregularidades a Contraloría',
    summary: 'Los informes cubren procesos del segundo trimestre de 2026 y señalan riesgos relacionados con mecanismos excepcionales, plazos, formalidades y respuestas a proveedores. La derivación de antecedentes no constituye una resolución de responsabilidad.',
    providerNote: 'A las empresas proveedoras les conviene conservar la trazabilidad de sus ofertas, responder oportunamente los foros y reclamos y revisar las comunicaciones y fechas de cada proceso.',
    source: 'https://www.chilecompra.cl/2026/09/observatorio-chilecompra-alerta-preventivamente-a-organismos-compradores-tras-derivar-56-informes-de-irregularidades-a-contraloria/',
    image: '/assets/news/observatorio.webp', imageAlt: 'Imagen publicada por ChileCompra junto a la nota del Observatorio sobre los informes derivados a Contraloría.',
  },
  {
    slug: 'orientaciones-compras-cierre-2026',
    date: '2026-10-13', dateLabel: '13 de octubre de 2026', category: 'Planificación',
    title: 'ChileCompra entrega orientaciones para el cierre de 2026 y la planificación de compras 2027',
    summary: 'Las orientaciones a organismos compradores incluyen revisar la ejecución del Plan Anual de Compras, evitar fragmentar contrataciones y preparar con anticipación las adquisiciones del año siguiente.',
    providerNote: 'Para las empresas proveedoras, seguir la planificación y las modificaciones justificadas del Plan Anual de Compras puede ayudar a anticipar rubros y fechas de futuras convocatorias.',
    source: 'https://www.chilecompra.cl/2026/10/chilecompra-entrega-orientaciones-tecnicas-para-fortalecer-la-eficiencia-de-las-compras-publicas-del-ultimo-trimestre-de-2026/',
    image: '/assets/news/planificacion.png', imageAlt: 'Imagen oficial de ChileCompra asociada a las orientaciones de eficiencia y planificación de compras.',
  },
  {
    slug: 'directiva-47-ciberseguridad',
    date: '2026-10-20', dateLabel: '20 de octubre de 2026', category: 'Ciberseguridad',
    title: 'La Directiva 47/2026 incorpora recomendaciones de ciberseguridad en las compras públicas',
    summary: 'La Directiva 47/2026 entrega recomendaciones para que las entidades incorporen medidas de seguridad de la información y ciberseguridad en sus procesos de compra, de acuerdo con los riesgos de cada contratación.',
    providerNote: 'Las empresas que prestan servicios tecnológicos o procesan datos para el Estado deberían revisar las exigencias de seguridad, gestión de incidentes, confidencialidad y tratamiento de información definidas en cada base.',
    source: 'https://www.chilecompra.cl/directivas-de-compra/',
    image: '/assets/news/ciberseguridad.jpg', imageAlt: 'Imagen oficial de ChileCompra en la presentación de la Directiva 47/2026 sobre ciberseguridad.',
  },
  {
    slug: 'plataforma-modular-primera-adjudicacion',
    date: '2026-11-26', dateLabel: '26 de noviembre de 2026', category: 'Mercado Público',
    title: 'La Plataforma Modular de Mercado Público registra su primera adjudicación en Licitaciones',
    summary: 'En sus primeras semanas, el módulo de Licitaciones registró siete procesos públicos y su primera adjudicación. La plataforma está en despliegue gradual y contempla también módulos de Subasta Inversa Electrónica y Consultas al Mercado.',
    providerNote: 'Al revisar una oportunidad, confirma en qué módulo está publicada y sigue las bases e instrucciones específicas del proceso.',
    source: 'https://www.chilecompra.cl/2026/11/plataforma-modular-de-mercado-publico-concreta-su-primera-adjudicacion-en-licitaciones-y-chilecompra-invita-a-mas-organismos-a-sumarse/',
    image: '/assets/news/plataforma-modular.webp', imageAlt: 'Imagen de la publicación oficial de ChileCompra sobre la Plataforma Modular de Mercado Público.',
  },
];

const esc = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const cards = articles.map((article) => `
<article class="bg-surface rounded-xl border border-border-subtle shadow-sm overflow-hidden flex flex-col h-full hover:shadow-md transition-shadow" data-market-news-card>
  <a href="/recursos/noticias/${article.slug}/" class="block h-44 bg-surface-container-high overflow-hidden" aria-label="Leer: ${esc(article.title)}">
    <img class="h-full w-full object-cover" src="${article.image}" alt="${esc(article.imageAlt)}" loading="lazy" width="800" height="400" />
  </a>
  <div class="p-5 flex flex-col flex-1">
    <div class="flex flex-wrap items-center gap-2 mb-3"><time class="font-code-sm text-code-sm text-text-secondary" datetime="${article.date}">${article.dateLabel}</time><span class="rounded-full bg-surface-container-low px-2.5 py-1 font-label-sm text-label-sm text-primary">${article.category}</span></div>
    <h3 class="font-headline-sm text-headline-sm text-text-primary leading-snug">${esc(article.title)}</h3>
    <p class="font-body-sm text-body-sm text-text-secondary mt-2 leading-relaxed">${esc(article.summary)}</p>
    <div class="mt-auto pt-5 flex items-center justify-between gap-3"><a class="font-label-md text-label-md text-primary font-semibold hover:underline" href="/recursos/noticias/${article.slug}/">Leer síntesis</a><a class="font-label-sm text-label-sm text-text-secondary hover:text-primary inline-flex items-center gap-1" href="${article.source}" target="_blank" rel="noopener noreferrer">Fuente oficial <span aria-hidden="true">↗</span></a></div>
  </div>
</article>`).join('\n');

const newsSection = `<!-- Noticias verificadas de compras públicas -->
<section id="noticias-mercado-publico" class="w-full px-margin lg:px-margin-desktop py-12 bg-surface scroll-mt-24" aria-labelledby="news-title">
  <div class="max-w-6xl mx-auto">
    <div class="mb-8">
      <div class="inline-flex items-center gap-1.5 font-code-sm text-code-sm uppercase tracking-wider text-primary font-semibold mb-1"><span class="material-symbols-outlined text-[16px]" aria-hidden="true">article</span> ACTUALIDAD · FUENTES OFICIALES</div>
      <h2 id="news-title" class="font-headline-lg text-headline-lg text-text-primary tracking-tight">Noticias de Mercado Público</h2>
      <p class="font-body-md text-body-md text-text-secondary mt-1 max-w-3xl">Seis noticias verificadas y resumidas para empresas proveedoras. Cada artículo conserva su fecha y enlace a ChileCompra. Leasy es independiente de ChileCompra y Mercado Público.</p>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-desktop">${cards}
    </div>
  </div>
</section>
`;
const sectionPattern = /<!-- Noticias verificadas de compras públicas -->[\s\S]*?(?=<!-- Annual Studies & Downloadable Ebooks -->)/;
if (!sectionPattern.test(resourceHtml)) throw new Error('No se encontró el bloque de noticias verificadas para actualizar.');
await writeFile(resourcePath, resourceHtml.replace(sectionPattern, newsSection), 'utf8');

const head = resourceHtml.match(/<head>[\s\S]*?<\/head>/)?.[0];
const header = resourceHtml.match(/<header[\s\S]*?<\/header>/)?.[0];
const footer = resourceHtml.match(/<footer[\s\S]*?<\/footer>/)?.[0];
if (!head || !header || !footer) throw new Error('No se pudieron recuperar shell público, navegación y pie del sitio.');
const articleRoot = resolve(root, 'Leasy.cl/dist/recursos/noticias');
for (const article of articles) {
  const articleHead = head
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(article.title)} | Leasy</title>`)
    .replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${esc(article.summary)}">`);
  const page = `<!doctype html><html lang="es">${articleHead}<body class="bg-app-bg font-body-md text-on-surface antialiased">${header}
<main class="w-full pt-20 bg-app-bg">
  <article class="mx-auto max-w-4xl px-margin lg:px-margin-desktop py-10 sm:py-14">
    <nav aria-label="Ruta de navegación" class="mb-6 font-body-sm text-body-sm text-text-secondary"><a class="text-primary hover:underline" href="/recursos/">Recursos</a><span aria-hidden="true"> / </span><a class="text-primary hover:underline" href="/recursos/#noticias-mercado-publico">Noticias de Mercado Público</a></nav>
    <div class="overflow-hidden rounded-2xl border border-border-subtle bg-white shadow-sm">
      <img class="block w-full max-h-[440px] object-cover" src="${article.image}" alt="${esc(article.imageAlt)}" width="1200" height="600" fetchpriority="high" />
      <div class="px-5 py-7 sm:px-9 sm:py-9">
        <div class="mb-4 flex flex-wrap items-center gap-2"><time class="font-code-sm text-code-sm text-text-secondary" datetime="${article.date}">${article.dateLabel}</time><span class="rounded-full bg-surface-container-low px-2.5 py-1 font-label-sm text-label-sm text-primary">${article.category}</span></div>
        <h1 class="font-headline-lg text-headline-lg text-text-primary tracking-tight">${esc(article.title)}</h1>
        <div class="mt-6 space-y-4 font-body-lg text-body-lg leading-relaxed text-text-secondary">
          <p>${esc(article.summary)}</p>
          <h2 class="pt-2 font-headline-md text-headline-md text-text-primary">Qué puede revisar una empresa proveedora</h2>
          <p>${esc(article.providerNote)}</p>
        </div>
        <div class="mt-8 rounded-xl border border-border-subtle bg-surface-container-low/60 p-4 text-sm text-text-secondary">
          <p><strong class="text-text-primary">Síntesis de Leasy.</strong> Este resumen se basa en la publicación enlazada y no sustituye el contenido oficial, las directivas ni las bases de cada proceso.</p>
          <p class="mt-2 text-xs">Imagen: ChileCompra.</p>
        </div>
        <div class="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <a class="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-subtle bg-white px-4 font-label-md text-label-md font-semibold text-primary hover:bg-surface-container-low" href="/recursos/#noticias-mercado-publico">Volver a Recursos</a>
          <a class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-container px-4 font-label-md text-label-md font-semibold text-on-primary hover:bg-primary" href="${article.source}" target="_blank" rel="noopener noreferrer">Leer publicación oficial de ChileCompra <span aria-hidden="true">↗</span></a>
        </div>
      </div>
    </div>
  </article>
</main>${footer}</body></html>`;
  const directory = resolve(articleRoot, article.slug);
  await mkdir(directory, { recursive: true });
  await writeFile(resolve(directory, 'index.html'), page, 'utf8');
}

console.log(`Recursos de Mercado Público actualizados: ${articles.length} tarjetas y artículos estáticos.`);
