import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const root = process.cwd();
const out = resolve(root, 'Leasy.cl/dist');
const catalog = JSON.parse(await readFile(resolve(out, 'plan-catalog.json'), 'utf8'));
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const route = (path) => path === '/' ? '/' : `${path}/`;
const nav = [
  ['Producto', '/producto'], ['Explorar', '/buscar'],
  ['Cómo funciona', '/inteligencia'], ['Planes', '/planes'], ['Preguntas frecuentes', '/faq'],
];
const pageData = {
  '/': {
    title: 'Leasy | Encuentra y organiza oportunidades de Mercado Público', description: 'Explora oportunidades de Mercado Público, evalúa su pertinencia y organiza el seguimiento de tu empresa con Leasy.',
    eyebrow: 'Herramientas para proveedores de Mercado Público', h1: 'Encuentra oportunidades que calzan con lo que ofrece tu empresa.', lead: 'Busca procesos públicos con los criterios de tu empresa, revisa por qué una oportunidad podría interesarte y organiza su seguimiento en LiciApp.',
    primary: ['Crear cuenta gratis', '/app/login?intent=register'], secondary: ['Conocer el producto', '/producto'],
    sectionTitle: 'De la búsqueda a una decisión mejor informada', sectionLead: 'Un flujo claro para revisar oportunidades sin perder de vista lo que importa a tu equipo.',
    cards: [
      ['01', 'Encuentra', 'Configura el perfil de tu empresa y filtra oportunidades por texto, región, modalidad y otros criterios disponibles.'],
      ['02', 'Prioriza', 'Usa las recomendaciones y su evidencia disponible como punto de partida. Revisa la ficha, las partidas y los documentos antes de decidir.'],
      ['03', 'Haz seguimiento', 'Guarda oportunidades, registra estado y notas, y revisa fechas, alertas y pendientes del equipo.'],
    ],
    extraTitle: 'Tu equipo conserva el control de cada decisión', extraLead: 'LiciApp ayuda a ordenar la búsqueda y el seguimiento. Confirma siempre los requisitos y condiciones en la publicación oficial.',
  },
  '/planes': {
    title: 'Planes y precios | Leasy', description: 'Compara Crece, Vuela y Brilla con precios y límites mensuales claros.',
    eyebrow: 'Planes Leasy · valores mensuales en CLP + IVA', h1: 'Elige el plan que se ajusta al trabajo de tu equipo.', lead: 'Compara usuarios, análisis mensuales y funciones disponibles. Crece es gratuito; los cambios a planes pagados se solicitan desde la app.',
    primary: ['Crear cuenta gratis', '/app/login?intent=register'], secondary: ['Conocer el producto', '/producto'],
    sectionTitle: 'Precios y límites vigentes', sectionLead: 'Las condiciones de cada plan se muestran con los datos del catálogo de suscripción.',
    cards: [
      ['Crece', 'Gratis para empezar', '1 usuario activo y límites mensuales para análisis, recomendaciones y oportunidades en seguimiento.'],
      ['Vuela', '$49.900 CLP + IVA al mes', 'Para equipos de hasta 3 usuarios, con más capacidad mensual de análisis y seguimiento.'],
      ['Brilla', '$79.900 CLP + IVA al mes', 'Para equipos de hasta 5 usuarios, con mayor capacidad mensual de análisis y seguimiento.'],
    ], extraTitle: 'Solicita un plan desde la aplicación', extraLead: 'Las solicitudes de planes pagados se revisan dentro de la app; la solicitud no realiza cobros en esta página ni cambia por sí sola una suscripción.',
  },
  '/producto': {
    title: 'Producto | Cómo funciona Leasy', description: 'Conoce cómo Leasy ayuda a buscar, evaluar y dar seguimiento a oportunidades públicas.',
    eyebrow: 'Producto Leasy', h1: 'Encuentra, prioriza y da seguimiento en un mismo flujo.', lead: 'LiciApp conecta la búsqueda con el perfil de tu empresa, muestra señales para enfocar la revisión y deja visibles los próximos pasos.',
    primary: ['Crear cuenta gratis', '/app/login?intent=register'], secondary: ['Ver planes', '/planes'],
    sectionTitle: 'Cómo se usa Leasy', sectionLead: 'Funciones disponibles hoy en LiciApp, descritas de forma directa.',
    cards: [
      ['01', 'Configura tu empresa', 'Define lo que ofrece tu negocio, junto con palabras clave, exclusiones, categorías, regiones y modalidades de compra.'],
      ['02', 'Enfoca la revisión', 'Filtra la bandeja, compara las recomendaciones con sus razones disponibles y abre la ficha para revisar antecedentes y partidas.'],
      ['03', 'Coordina el seguimiento', 'Guarda oportunidades, registra su etapa y notas, y consulta fechas, alertas y tareas de preparación.'],
    ], extraTitle: 'Más contexto para decidir', extraLead: 'El análisis resume antecedentes disponibles y puede ayudar a revisar documentos. Comprueba siempre las bases y fuentes oficiales antes de ofertar.',
  },
  '/buscar': {
    title: 'Explorar oportunidades | Leasy', description: 'Explora oportunidades públicas y revisa los filtros disponibles en LiciApp.',
    eyebrow: 'Exploración de oportunidades', h1: 'Busca con los criterios de tu empresa.', lead: 'Revisa oportunidades de Mercado Público en una bandeja filtrable. Combina términos de búsqueda con región, modalidad y otros criterios disponibles para enfocar la revisión.',
    primary: ['Entrar a la aplicación', '/app/login'], secondary: ['Crear cuenta y configurar mi empresa', '/app/login?intent=register'],
    sectionTitle: 'Una búsqueda que lleva a una revisión concreta', sectionLead: 'La afinidad ayuda a ordenar la exploración; cada oportunidad requiere revisión propia.',
    cards: [
      ['01', 'Filtra la bandeja', 'Busca por palabras y criterios disponibles para acotar resultados al tipo de oferta que entrega tu empresa.'],
      ['02', 'Revisa la evidencia', 'Abre la ficha, verifica descripción, fechas, organismo y partidas disponibles. La cobertura de datos puede variar según la oportunidad.'],
      ['03', 'Guarda lo relevante', 'Pasa las oportunidades que quieras trabajar a Seguimiento y deja fuera las que no calzan.'],
    ], extraTitle: 'La prioridad final es tuya', extraLead: 'Las sugerencias de Leasy sirven como apoyo. Revisa requisitos, fechas y antecedentes en las fuentes oficiales antes de decidir.',
  },
  '/inteligencia': {
    title: 'Análisis y seguimiento | Leasy', description: 'Analiza fichas, organiza oportunidades y consulta tus reportes en Leasy.',
    eyebrow: 'Análisis y seguimiento', h1: 'Pasa de encontrar una oportunidad a saber qué revisar.', lead: 'Consulta los antecedentes disponibles, organiza una oportunidad para tu equipo y mantén a la vista sus etapas y plazos.',
    primary: ['Crear cuenta gratis', '/app/login?intent=register'], secondary: ['Ver preguntas frecuentes', '/ayuda'],
    sectionTitle: 'Herramientas para evaluar y coordinar', sectionLead: 'Funciones concretas de la aplicación, sin promesas de adjudicación ni resultados comerciales.',
    cards: [
      ['01', 'Analiza la ficha', 'Consulta los datos estructurados disponibles y usa el análisis de documentos para apoyar la lectura de requisitos y antecedentes.'],
      ['02', 'Sigue el proceso', 'Registra estado, notas y fechas de trabajo; revisa el calendario y las alertas asociadas a oportunidades guardadas.'],
      ['03', 'Mira tu actividad', 'Consulta reportes de las oportunidades de tu empresa según sus etapas y los filtros disponibles.'],
    ], extraTitle: 'Leasy no reemplaza las fuentes oficiales', extraLead: 'La información y el análisis son apoyo para tu equipo. Confirma las condiciones vigentes en Mercado Público y en los documentos de cada proceso.',
  },
  '/recursos': {
    title: 'Recursos | Leasy', description: 'Orientación práctica para explorar Mercado Público y organizar el trabajo de proveedores.',
    eyebrow: 'Recursos para proveedores', h1: 'Entiende el proceso y prepara mejor tus decisiones.', lead: 'Una colección de orientaciones para conocer modalidades de compra, revisar antecedentes y ordenar el trabajo de tu empresa.',
    primary: ['Crear cuenta gratis', '/app/login?intent=register'], secondary: ['Ver preguntas frecuentes', '/ayuda'],
    sectionTitle: 'Empieza por lo que necesitas', sectionLead: 'Usa estas guías como orientación general y confirma siempre la información en fuentes oficiales.',
    cards: [
      ['01', 'Conoce las oportunidades', 'Entiende qué información revisar en una licitación, Compra Ágil o Convenio Marco antes de evaluar una participación.'],
      ['02', 'Revisa los requisitos', 'Identifica plazos, documentos solicitados, partidas y condiciones de entrega en los antecedentes del proceso.'],
      ['03', 'Ordena el seguimiento', 'Define responsables, fechas y próximos pasos para que el equipo comparta el estado de cada oportunidad.'],
    ], extraTitle: 'Una guía no sustituye las bases', extraLead: 'Las condiciones pueden variar entre procesos. Consulta la publicación oficial y sus anexos antes de preparar una oferta.',
  },
  '/ayuda': {
    title: 'Preguntas frecuentes | Leasy', description: 'Respuestas sobre funciones, planes y acceso a Leasy.',
    eyebrow: 'Ayuda', h1: 'Respuestas claras para empezar.', lead: 'Conoce qué hace Leasy, cómo se organiza el trabajo y dónde revisar las condiciones de los planes.',
    primary: ['Crear cuenta gratis', '/app/login?intent=register'], secondary: ['Ver planes', '/planes'],
    sectionTitle: 'Preguntas frecuentes', sectionLead: 'Información sobre las funciones y el uso de la aplicación.',
    cards: [
      ['¿Qué es Leasy?', 'Una aplicación para que empresas proveedoras exploren oportunidades de Mercado Público, revisen antecedentes y organicen su seguimiento.'],
      ['¿Cómo encuentro oportunidades para mi empresa?', 'Configura los productos o servicios, palabras clave, exclusiones, regiones y modalidades de tu empresa. Después puedes combinar esos criterios con los filtros de la bandeja.'],
      ['¿Cómo me ayuda a priorizar?', 'Leasy muestra señales de afinidad y las razones disponibles para orientar la revisión. Comprueba la ficha, las partidas y los documentos; la sugerencia no confirma que puedas cumplir ni garantiza resultados.'],
      ['¿Qué puedo hacer al guardar una oportunidad?', 'Puedes organizar su etapa, añadir notas y fechas, consultar pendientes en el calendario y revisar alertas disponibles. También puedes preparar tareas y documentos desde la aplicación.'],
      ['¿Leasy presenta ofertas por mi empresa?', 'No. Leasy ayuda a buscar, analizar y organizar el trabajo. La decisión y presentación de ofertas corresponden a tu empresa.'],
      ['¿Puedo comenzar gratis?', 'El plan Crece es gratuito e incluye límites de uso. Los detalles de usuarios, análisis y seguimiento aparecen en la página de planes.'],
      ['¿Qué pasa al elegir un plan pagado?', 'El botón conserva el plan elegido y te lleva al registro. Desde la app puedes revisar sus condiciones y solicitar el cambio; la página pública no realiza cobros ni modifica tu suscripción.'],
      ['¿Leasy pertenece a ChileCompra?', 'No. Leasy es una plataforma independiente y no representa a ChileCompra ni a la Dirección de Compras y Contratación Pública.'],
    ], extraTitle: '¿Necesitas revisar las funciones?', extraLead: 'Explora el producto y sus planes antes de crear una cuenta.',
  },
  '/nosotros': {
    title: 'Sobre Leasy | Herramientas para proveedores', description: 'Leasy es una plataforma independiente para ayudar a empresas proveedoras a organizar su trabajo en Mercado Público.',
    eyebrow: 'Sobre Leasy', h1: 'Más claridad para trabajar con oportunidades públicas.', lead: 'Leasy acerca herramientas de búsqueda, análisis y seguimiento a las empresas que evalúan vender sus productos o servicios al Estado.',
    primary: ['Conocer el producto', '/producto'], secondary: ['Crear cuenta gratis', '/app/login?intent=register'],
    sectionTitle: 'Una plataforma independiente', sectionLead: 'Leasy no es un organismo público y no garantiza adjudicaciones. Su propósito es ayudar a los equipos a organizar información y decisiones.',
    cards: [
      ['01', 'Información para revisar', 'Accede a oportunidades y antecedentes disponibles desde la aplicación.'],
      ['02', 'Criterio de cada empresa', 'Las herramientas acompañan el análisis; la decisión de participar corresponde al proveedor.'],
      ['03', 'Trabajo organizado', 'Mantén etapas, notas y plazos visibles para coordinar el seguimiento.'],
    ], extraTitle: 'Conoce Leasy en la práctica', extraLead: 'Revisa las funciones disponibles y elige si se ajustan a la forma de trabajo de tu empresa.',
  },
  '/simulador': {
    title: 'Guía para evaluar oportunidades | Leasy', description: 'Preguntas útiles para que tu empresa evalúe si una oportunidad pública se ajusta a su capacidad.',
    eyebrow: 'Guía práctica', h1: 'Evalúa una oportunidad con tu equipo.', lead: 'Antes de preparar una oferta, compara lo que pide el proceso con los productos, servicios, capacidad y plazos que tu empresa puede sostener.',
    primary: ['Crear cuenta gratis', '/app/login?intent=register'], secondary: ['Ver recursos', '/recursos'],
    sectionTitle: 'Una revisión en tres pasos', sectionLead: 'Esta guía orienta la conversación; no calcula probabilidades ni reemplaza una evaluación comercial.',
    cards: [
      ['01', '¿Qué necesita el comprador?', 'Revisa el objeto de compra, las partidas, especificaciones, documentos y fechas publicados.'],
      ['02', '¿Podemos cumplir?', 'Contrasta cantidades, cobertura, plazos, requisitos administrativos y capacidad de tu equipo.'],
      ['03', '¿Qué decisión tomamos?', 'Registra dudas, responsables y próximos pasos. Si faltan antecedentes, consulta la fuente oficial.'],
    ], extraTitle: 'Usa Seguimiento para organizarte', extraLead: 'Guarda la oportunidad en la aplicación si tu equipo quiere mantener visibles su etapa y sus fechas.',
  },
  '/autores/rodrigo-astudillo': {
    title: 'Ideas y orientación | Leasy', description: 'Orientación para conocer las oportunidades y organizar el trabajo en Mercado Público.',
    eyebrow: 'Ideas de Leasy', h1: 'Aprende a tu ritmo y decide con contexto.', lead: 'Encuentra orientaciones generales para entender oportunidades públicas y revisar cómo se conectan con las capacidades de tu empresa.',
    primary: ['Ver recursos', '/recursos'], secondary: ['Preguntas frecuentes', '/ayuda'],
    sectionTitle: 'Ideas para llevar a la práctica', sectionLead: 'Revisa cada proceso con atención a sus condiciones particulares.',
    cards: [
      ['01', 'Comprende la compra', 'Parte por el objeto, las condiciones y los plazos que informa el comprador.'],
      ['02', 'Contrasta tu capacidad', 'Revisa si tu empresa puede cumplir la entrega y los requisitos solicitados.'],
      ['03', 'Organiza el seguimiento', 'Deja visibles las preguntas y acciones que debe resolver tu equipo.'],
    ], extraTitle: 'Consulta fuentes oficiales', extraLead: 'Los recursos de Leasy son orientación general y no sustituyen las bases ni sus aclaraciones.',
  },
  '/recursos/convenio-marco-2026': {
    title: 'Guía para revisar una oportunidad | Leasy', description: 'Una orientación general para revisar requisitos y condiciones de una compra pública.',
    eyebrow: 'Guía para proveedores', h1: 'Qué revisar antes de decidir participar.', lead: 'Lee el proceso completo, identifica lo que se solicita y compara sus condiciones con la capacidad de tu empresa.',
    primary: ['Ver más recursos', '/recursos'], secondary: ['Explorar Leasy', '/producto'],
    sectionTitle: 'Puntos de revisión', sectionLead: 'Los detalles cambian según el proceso y deben confirmarse en la publicación oficial.',
    cards: [
      ['01', 'Alcance y partidas', 'Confirma el producto o servicio, las cantidades y las especificaciones solicitadas.'],
      ['02', 'Condiciones y fechas', 'Revisa plazos, entregas, consultas, documentos y condiciones de evaluación.'],
      ['03', 'Capacidad de respuesta', 'Evalúa disponibilidad, logística, equipo y costos antes de comprometer una oferta.'],
    ], extraTitle: 'Organiza los próximos pasos', extraLead: 'Puedes guardar oportunidades y coordinar su seguimiento dentro de LiciApp.',
  },
  '/recursos/categoria/convenio-marco': {
    title: 'Guías de Mercado Público | Leasy', description: 'Orientación general para proveedores que exploran compras públicas.',
    eyebrow: 'Guías y conceptos', h1: 'Una base clara para revisar compras públicas.', lead: 'Conoce preguntas útiles para explorar modalidades de compra y entender los requisitos de cada oportunidad.',
    primary: ['Ver recursos', '/recursos'], secondary: ['Preguntas frecuentes', '/ayuda'],
    sectionTitle: 'Conceptos para revisar', sectionLead: 'Cada proceso puede tener condiciones distintas. Consulta su documentación oficial.',
    cards: [
      ['01', 'Modalidad', 'Identifica cómo se realiza la compra y qué pasos indica el comprador.'],
      ['02', 'Requisitos', 'Revisa antecedentes, especificaciones, documentos y criterios publicados.'],
      ['03', 'Seguimiento', 'Anota fechas y preguntas para que el equipo mantenga una revisión ordenada.'],
    ], extraTitle: 'Explora el flujo de Leasy', extraLead: 'La aplicación reúne búsqueda, análisis de fichas y seguimiento de oportunidades.',
  },
  '/inteligencia/competencia': {
    title: 'Revisa tu oportunidad | Leasy', description: 'Organiza el análisis de oportunidades y los antecedentes disponibles.',
    eyebrow: 'Análisis comercial', h1: 'Analiza la oportunidad desde la realidad de tu empresa.', lead: 'Revisa los antecedentes publicados y contrástalos con tus productos, servicios, experiencia y capacidad de respuesta.',
    primary: ['Conocer el producto', '/producto'], secondary: ['Crear cuenta gratis', '/app/login?intent=register'],
    sectionTitle: 'Preguntas para una revisión útil', sectionLead: 'Leasy ayuda a organizar la información; no predice adjudicaciones ni resultados de competidores.',
    cards: [
      ['01', '¿Qué problema resuelve?', 'Comprueba si lo solicitado se relaciona con la oferta de tu empresa.'],
      ['02', '¿Qué condiciones aplican?', 'Revisa documentación, plazos y especificaciones del proceso.'],
      ['03', '¿Qué debe hacer el equipo?', 'Define responsables, dudas y siguientes tareas antes de decidir.'],
    ], extraTitle: 'Decide con los antecedentes a la vista', extraLead: 'Consulta las fuentes oficiales y documenta la decisión de tu equipo.',
  },
  '/inteligencia/competencia/comparar': {
    title: 'Cómo evaluar una oportunidad | Leasy', description: 'Criterios para revisar la pertinencia y capacidad antes de participar en un proceso.',
    eyebrow: 'Criterios de evaluación', h1: 'Compara lo que pide el proceso con lo que puedes ofrecer.', lead: 'Una revisión ordenada ayuda a reconocer compatibilidades, brechas y preguntas que conviene resolver.',
    primary: ['Ver la guía práctica', '/simulador'], secondary: ['Explorar Leasy', '/producto'],
    sectionTitle: 'Revisa cuatro dimensiones', sectionLead: 'La evaluación corresponde a tu empresa y debe basarse en los antecedentes vigentes.',
    cards: [
      ['01', 'Producto o servicio', '¿La descripción y las especificaciones coinciden con lo que ofrece tu empresa?'],
      ['02', 'Capacidad operativa', '¿Puedes cumplir cantidades, cobertura, despacho y plazos?'],
      ['03', 'Requisitos', '¿Cuentas con los documentos y condiciones solicitados?'],
    ], extraTitle: 'Registra las dudas pendientes', extraLead: 'Deja notas y fechas de revisión para que tu equipo pueda continuar el análisis.',
  },
};
pageData['/faq'] = { ...pageData['/ayuda'], title: 'Preguntas frecuentes | Leasy', description: 'Respuestas sobre búsqueda, análisis, seguimiento, planes y acceso a Leasy.' };
const faq = pageData['/ayuda'];
const defaultPage = (path) => ({ ...pageData['/recursos'], title: 'Orientación para proveedores | Leasy', eyebrow: 'Orientación Leasy', h1: 'Revisa cada oportunidad con información clara.', lead: 'Conoce los antecedentes, contrasta las condiciones con tu empresa y organiza los próximos pasos.', primary: ['Ver producto', '/producto'], secondary: ['Preguntas frecuentes', '/faq'], sectionTitle: 'Un proceso de revisión ordenado', sectionLead: 'Consulta siempre las condiciones oficiales del proceso.', cards: [['01','Lee los antecedentes','Identifica los requisitos, partidas y fechas publicados.'],['02','Evalúa tu capacidad','Compara las condiciones con lo que tu empresa puede ofrecer.'],['03','Organiza el trabajo','Registra dudas, decisiones y fechas de seguimiento.']], extraTitle:'Conoce Leasy', extraLead:'Herramientas para buscar, analizar y dar seguimiento en LiciApp.' });
const allPaths = Object.keys(pageData);
const planCards = catalog.plans.map((plan, index) => `<article class="plan-card ${index === 1 ? 'featured' : ''}"><p class="plan-audience">${escapeHtml(plan.audience)}</p>${index === 1 ? '<span class="recommended">Una opción equilibrada para equipos pequeños</span>' : ''}<h3>${escapeHtml(plan.name)}</h3><p class="price">${plan.priceClp === 0 ? 'Gratis' : `$${new Intl.NumberFormat('es-CL').format(plan.priceClp)} CLP`}<small>${plan.priceClp === 0 ? ' plan gratuito' : '+ IVA / mes'}</small></p><p class="plan-description">${escapeHtml(plan.description)}</p><ul>${plan.benefits.map((benefit) => `<li>${escapeHtml(benefit)}</li>`).join('')}</ul><a class="button ${index === 1 ? 'primary' : 'secondary'}" href="/app/login?intent=register&amp;returnTo=${encodeURIComponent(`/app/planes?plan=${plan.id}`)}">${plan.priceClp === 0 ? 'Crear cuenta gratis' : `Ver plan ${escapeHtml(plan.name)} en la app`}</a></article>`).join('');
const shell = (path, page) => {
  const isPlans = path === '/planes';
  const isFaq = path === '/ayuda' || path === '/faq';
  const activePath = path === '/ayuda' ? '/faq' : path;
  const links = nav.map(([label, href]) => `<a href="${route(href)}"${href === activePath ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`).join('');
  const detail = isPlans ? `<section class="plans"><div class="section-heading"><p class="eyebrow">Planes Leasy</p><h2>Funciones y límites claros</h2><p>Precios mensuales en pesos chilenos más IVA para Vuela y Brilla. Crece es gratuito.</p></div><div class="plan-grid">${planCards}</div><p class="note">Los planes pagados se solicitan desde la app. La solicitud se revisa y no genera un cobro en esta página.</p></section>` : `<section class="steps"><div class="section-heading"><p class="eyebrow">${escapeHtml(page.eyebrow)}</p><h2>${escapeHtml(page.sectionTitle)}</h2><p>${escapeHtml(page.sectionLead)}</p></div>${isFaq ? `<div class="faq-list">${page.cards.map(([q,a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join('')}</div>` : `<div class="card-grid">${page.cards.map(([number,title,copy]) => `<article class="feature-card"><span class="card-number">${escapeHtml(number)}</span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(copy)}</p></article>`).join('')}</div>`}</section>`;
  const homeExtra = path === '/' ? `<section class="proof"><div><span class="eyebrow">Búsqueda</span><h2>Empieza por lo que vende tu empresa.</h2><p>El perfil de la empresa sirve para orientar recomendaciones y filtros. Puedes actualizarlo cuando cambie tu oferta o cobertura.</p><a class="text-link" href="/producto/">Ver cómo funciona <span aria-hidden="true">→</span></a></div><div class="proof-panel"><span class="panel-label">Flujo de trabajo</span><ol><li><b>Explora</b><span>Busca y filtra oportunidades</span></li><li><b>Evalúa</b><span>Revisa fichas y documentos</span></li><li><b>Organiza</b><span>Guarda etapas, notas y fechas</span></li></ol><small>La información y cobertura pueden variar por oportunidad. Verifica siempre las fuentes oficiales.</small></div></section>` : '';
  const productPreview = `<div class="hero-visual" role="img" aria-label="Vista ilustrativa del flujo de trabajo en LiciApp"><div class="preview-top"><span class="visual-brand"><i></i> LiciApp <small>· por Leasy</small></span><span class="visual-status">Flujo de trabajo</span></div><div class="preview-heading"><span class="preview-kicker">OPORTUNIDADES PARA TU EMPRESA</span><h2>De encontrar a organizar</h2><p>Una revisión clara, paso a paso.</p></div><div class="preview-steps"><div class="preview-step"><span class="step-mark search-mark">⌕</span><div><b>Explora</b><small>Filtros y perfil de empresa</small></div><span class="step-check">01</span></div><div class="preview-step"><span class="step-mark review-mark">◎</span><div><b>Prioriza</b><small>Señales y evidencia disponible</small></div><span class="step-check">02</span></div><div class="preview-step"><span class="step-mark track-mark">✓</span><div><b>Da seguimiento</b><small>Etapas, notas y fechas</small></div><span class="step-check">03</span></div></div><div class="preview-footer"><span class="preview-footer-icon">✓</span><span><b>La decisión es de tu equipo</b><small>Confirma siempre las bases oficiales</small></span></div></div>`;
  const microcopy = path === '/planes' ? 'Los planes pagados se solicitan desde la app; esta página no realiza cobros.' : 'Comienza con Crece, el plan gratuito con límites de uso. Revisa los detalles en la página de planes.';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${escapeHtml(page.description)}"><meta name="theme-color" content="#12264a"><title>${escapeHtml(page.title)}</title><link rel="icon" href="/logo-leasy.jpg" type="image/jpeg"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@500;600;700;800&display=swap" rel="stylesheet"><link rel="stylesheet" href="/site.css?v=public-polish-1"><script defer src="/site.js?v=public-polish-1"></script></head><body><header class="site-header"><a class="brand" href="/" aria-label="Leasy, inicio"><img src="/logo-leasy.jpg" alt="Leasy"></a><button class="menu-toggle" type="button" aria-expanded="false" aria-controls="main-nav"><span></span><span></span><span></span><b class="sr-only">Abrir menú</b></button><nav class="main-nav" id="main-nav">${links}</nav><div class="header-actions"><a class="login-link" href="/app/login">Iniciar sesión</a><a class="button primary header-cta" href="/app/login?intent=register">Crear cuenta gratis</a></div></header><main><section class="hero"><div class="hero-copy"><p class="eyebrow"><span class="eyebrow-dot"></span>${escapeHtml(page.eyebrow)}</p><h1>${escapeHtml(page.h1)}</h1><p class="lead">${escapeHtml(page.lead)}</p><div class="hero-actions"><a class="button primary" href="${page.primary[1]}">${escapeHtml(page.primary[0])}<span aria-hidden="true">→</span></a><a class="button secondary" href="${page.secondary[1]}">${escapeHtml(page.secondary[0])}</a></div><p class="microcopy">${escapeHtml(microcopy)}</p></div>${productPreview}</section>${detail}${homeExtra}<section class="closing"><div><p class="eyebrow">Disponible en Leasy</p><h2>${escapeHtml(page.extraTitle)}</h2><p>${escapeHtml(page.extraLead)}</p></div><a class="button white" href="/app/login?intent=register">Crear cuenta gratis <span aria-hidden="true">→</span></a></section></main><footer class="site-footer"><a class="footer-brand" href="/">Leasy</a><p>Herramientas para explorar y organizar oportunidades de Mercado Público.</p><nav aria-label="Enlaces del sitio">${nav.map(([label,href])=>`<a href="${route(href)}">${escapeHtml(label)}</a>`).join('')}<a href="/nosotros/">Sobre Leasy</a></nav><small>Leasy es una plataforma independiente; no representa a ChileCompra ni a la Dirección de Compras y Contratación Pública. Revisa las fuentes oficiales antes de tomar decisiones.</small><small>© 2026 Leasy</small></footer></body></html>`;
};
for (const path of allPaths) {
  const page = pageData[path];
  const file = path === '/' ? resolve(out, 'index.html') : resolve(out, path.slice(1), 'index.html');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, shell(path, page), 'utf8');
}
// Public pages that previously advertised features or metrics that are not available are
// kept at their existing URLs but use the reviewed, factual product explanation.
const legacy = ['/autores/rodrigo-astudillo','/recursos/convenio-marco-2026','/recursos/categoria/convenio-marco','/inteligencia/competencia','/inteligencia/competencia/comparar'];
for (const path of legacy) {
  if (allPaths.includes(path)) continue;
  const file = resolve(out, path.slice(1), 'index.html');
  const page = defaultPage(path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, shell(path, page), 'utf8');
}
