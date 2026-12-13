(() => {
  'use strict';

  const APP_URL = '/app/login';
  const REGISTER_URL = '/app/login?intent=register';
  const DEMO_URL = 'mailto:contacto@leasy.cl?subject=Solicitud%20de%20demo%20Leasy';
  let PLAN_CATALOG = [];
  let TRIAL_DAYS = 0;

  const ROUTES = [
    ['comparar', '/inteligencia/competencia/comparar/'],
    ['simulador', '/simulador/'],
    ['preguntas frecuentes', '/ayuda/'],
    ['recursos', '/recursos/'],
    ['inteligencia', '/inteligencia/'],
    ['competencia', '/inteligencia/competencia/'],
    ['producto', '/producto/'],
    ['planes', '/planes/'],
    ['precios', '/planes/'],
    ['inicio', '/'],
  ];
  const normalize = (value) => (value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('es');

  function routeFor(label) {
    const text = normalize(label);
    if (/demo|whatsapp|hablar con|contactar|agendar|llamada técnica/.test(text)) return DEMO_URL;
    if (/crear cuenta|comenzar gratis|prueba gratis|prueba gratuita|probar gratis|probar leasy|prueba leasy|solicitar acceso/.test(text)) return REGISTER_URL;
    if (/(iniciar sesión|iniciar sesion|acceder|ir a la aplicación|ir a la aplicacion)/.test(text)) return APP_URL;
    if (/^#?(conveniomarco|chilecompra|mercadopublico|licitacioneschile)$/.test(text.replace(/\s/g, ''))) return '/recursos/categoria/convenio-marco/';
    if (/motor de licitaciones|motor de búsqueda|licitaciones en tiempo real|explorador/.test(text)) return '/buscar/';
    if (/alertas/.test(text)) return '/app/alertas';
    if (/gestor de documentación|gestor de documentacion/.test(text)) return '/app/seguimiento';
    if (/predictor de adjudicación|predictor de adjudicacion|reportes de mercado/.test(text)) return '/inteligencia/';
    if (/integración api|integracion api|api y datos abiertos/.test(text)) return 'mailto:contacto@leasy.cl?subject=Consulta%20sobre%20integraci%C3%B3n%20API';
    if (/copiar enlace/.test(text)) return '#copiar-enlace';
    if (/leer\b|ver todas|categorías|categorias|orden de compra en mercado público/.test(text)) return '/recursos/';
    if (/ver grabación|ver grabacion|tour interactivo/.test(text)) return DEMO_URL;
    if (/explorar mapa territorial|ver ficha técnica completa/.test(text)) return '/inteligencia/';
    if (/linkedin|orcid|^𝕏$/.test(text)) return 'mailto:contacto@leasy.cl?subject=Consulta%20por%20contacto%20de%20Leasy';
    if (/simular|simulador|calculadora|ponderaciones|garantías|garantias/.test(text)) return '/simulador/';
    if (/auditar|competidor|competencia|proveedor de ejemplo/.test(text)) return '/inteligencia/competencia/';
    if (/conectar catálogo|conectar catalogo|gestionar mi catálogo|gestionar mi catalogo|ver ficha leasy/.test(text)) return APP_URL;
    if (/organismos compradores|organismo comprador|buscar|explorar oportunidades/.test(text)) return '/buscar/';
    if (/autor|publicaciones/.test(text)) return '/autores/rodrigo-astudillo/';
    if (/descargar|plantilla|informe pdf|modelo/.test(text)) return 'mailto:contacto@leasy.cl?subject=Consulta%20por%20recurso%20Leasy';
    if (/sobre leasy|qué es leasy|que es leasy/.test(text)) return '/producto/';
    if (/términos|terminos|condiciones|privacidad|seguridad/.test(text)) return 'mailto:contacto@leasy.cl?subject=Consulta%20sobre%20condiciones%20y%20privacidad';
    if (/datos abiertos|api/.test(text)) return '/recursos/';
    if (/centro de ayuda|ayuda/.test(text)) return '/ayuda/';
    if (/artículo|articulo|guía|guia|análisis|analisis/.test(text)) return '/recursos/convenio-marco-2026/';
    if (/volver a (todos los )?recursos|biblioteca completa|todos los recursos|blog/.test(text)) return '/recursos/';
    for (const [key, path] of ROUTES) if (text.includes(key)) return path;
    if (text.includes('buscar oportunidad') || text.includes('explorador')) return '/buscar/';
    if (text.includes('conoce leasy') || text.includes('qué es leasy') || text.includes('que es leasy')) return '/producto/';
    if (text.includes('convenio marco')) return '/recursos/categoria/convenio-marco/';
    if (text.includes('contacto') || text.includes('correo')) return 'mailto:contacto@leasy.cl';
    return null;
  }

  function fixAnchors() {
    document.querySelectorAll('a').forEach((anchor) => {
      const label = anchor.innerText || anchor.getAttribute('aria-label') || anchor.title;
      const href = (anchor.getAttribute('href') || '').trim();
      if (anchor.closest('header') && /leasy|oportuna|insights/i.test(label)) {
        anchor.href = '/';
        return;
      }
      if (href && href !== '#') {
        if (/^https?:\/\//i.test(href) && !/^https?:\/\/(app\.)?leasy\.cl\//i.test(href)) return;
        if (href.startsWith('#')) {
          const target = document.getElementById(href.slice(1));
          if (target) return;
        } else if (!href.startsWith('/')) return;
        else if (href === APP_URL || href.startsWith('/')) return;
      }

      const destination = routeFor(label);
      if (destination) {
        anchor.href = destination;
        if (destination === '#copiar-enlace') {
          anchor.setAttribute('aria-label', 'Copiar enlace de esta página');
          anchor.addEventListener('click', async (event) => {
            event.preventDefault();
            try {
              await navigator.clipboard.writeText(location.href);
              anchor.textContent = 'Enlace copiado';
            } catch {
              anchor.href = location.href;
              anchor.textContent = 'Abrir este artículo';
            }
          });
        }
        return;
      }

      if (href.startsWith('#') && href.length > 1 && document.getElementById(href.slice(1))) return;
      const labelNode = document.createElement('span');
      labelNode.className = `${anchor.className} leasy-unavailable-link`.trim();
      labelNode.textContent = anchor.textContent || 'Enlace no disponible';
      labelNode.setAttribute('aria-disabled', 'true');
      if (anchor.title) labelNode.title = anchor.title;
      anchor.replaceWith(labelNode);
    });
  }

  function ensureConversionLinks() {
    // Stitch already includes login and trial CTAs in its header. Keep that
    // layout intact; route conversion handles each existing link in place.
    const nav = document.querySelector('header nav');
    if (!nav || nav.querySelector('[data-path="preguntas-frecuentes"]')) return;
    const template = nav.querySelector('a');
    const link = template ? template.cloneNode(false) : document.createElement('a');
    link.dataset.path = 'preguntas-frecuentes';
    link.href = '/ayuda/';
    link.textContent = 'Preguntas frecuentes';
    nav.append(link);
  }

  function connectPublicSearch() {
    document.querySelectorAll('#searchTrigger').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        window.location.assign('/buscar/');
      });
    });
  }

  function renderPlans() {
    document.querySelectorAll('[data-leasy-plan-catalog]').forEach((container) => {
      if (!PLAN_CATALOG.length) {
        container.innerHTML = '<p role="status">No pudimos cargar los planes. Recarga la página para volver a intentarlo.</p>';
        return;
      }
      container.innerHTML = `<div class="leasy-plan-grid">${PLAN_CATALOG.map((plan, index) => `
        <article class="leasy-plan ${index === 1 ? 'leasy-plan-featured' : ''}">
          <span class="leasy-plan-label">${index === 0 ? 'Para comenzar' : index === 1 ? 'Más herramientas' : 'Para equipos'}</span>
          <h3>${plan.name}</h3>
          <p class="leasy-price">${plan.priceUf === 0 ? 'Gratis' : `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(plan.priceUf)} UF <small>+ IVA / mes</small>`}</p>
          <p>${plan.description}</p>
          <ul>${plan.benefits.map((feature) => `<li>${feature}</li>`).join('')}</ul>
          <a class="leasy-button ${index === 1 ? '' : 'leasy-button-secondary'}" href="${APP_URL}?plan=${encodeURIComponent(plan.id)}&intent=register">${plan.priceUf === 0 ? 'Comenzar gratis' : TRIAL_DAYS > 0 ? `Probar ${TRIAL_DAYS} días` : 'Ver plan en la app'}</a>
        </article>`).join('')}</div>`;
    });
  }

  async function loadPlanCatalog() {
    try {
      const response = await fetch('/plan-catalog.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('catalog unavailable');
      const catalog = await response.json();
      if (!Array.isArray(catalog.plans) || catalog.plans.length !== 3) throw new Error('invalid catalog');
      PLAN_CATALOG = catalog.plans;
      TRIAL_DAYS = Number.isInteger(catalog.trialDays) && catalog.trialDays > 0 ? catalog.trialDays : 0;
    } catch {
      PLAN_CATALOG = [];
    }
    renderPlans();
  }

  function installMobileNavigation() {
    const nav = document.querySelector('header.fixed nav');
    if (!nav) return;
    const head = nav.parentElement;
    if (!head || head.querySelector('.leasy-mobile-toggle')) return;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'leasy-mobile-toggle';
    toggle.setAttribute('aria-label', 'Abrir menú');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', nav.id || 'leasy-mobile-nav');
    if (!nav.id) nav.id = 'leasy-mobile-nav';
    toggle.innerHTML = '<span></span><span></span><span></span>';
    head.append(toggle);
    const close = () => {
      nav.classList.remove('leasy-mobile-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Abrir menú');
    };
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
      nav.classList.toggle('leasy-mobile-open', open);
    });
    nav.querySelectorAll('a').forEach((link) => link.addEventListener('click', close));
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
    document.addEventListener('click', (event) => { if (!head.contains(event.target)) close(); });
  }

  void loadPlanCatalog();
  fixAnchors();
  installMobileNavigation();
  ensureConversionLinks();
  connectPublicSearch();
})();

// Sitio público: asistente local de orientación. Se carga desde el paquete estático compartido.
(() => {
  if (document.getElementById('leasy-public-chat-loader')) return;
  const source = document.currentScript && document.currentScript.src ? document.currentScript.src : `${location.origin}/leasy-global.js`;
  const base = new URL('.', source);
  const stylesheet = document.createElement('link');
  stylesheet.id = 'leasy-public-chat-styles';
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('leasy-chat.css?v=prototype-1', base).href;
  document.head.append(stylesheet);
  const assistant = document.createElement('script');
  assistant.id = 'leasy-public-chat-loader';
  assistant.src = new URL('leasy-chat.js?v=prototype-1', base).href;
  assistant.defer = true;
  document.head.append(assistant);
})();
