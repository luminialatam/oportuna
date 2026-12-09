const origin = process.argv[2];
if (!origin) {
  process.stderr.write('Falta la variable protegida LEASY_PUBLIC_BASE_URL.\n');
  process.exit(2);
}
const base = new URL(origin);

if (base.protocol !== 'https:') {
  process.stderr.write('Usa el origen HTTPS de Oportuna.\n');
  process.exit(2);
}

async function checkFrontend() {
  try {
    let appHtml = '';
    const checks = [
      { path: '/', app: false, plans: false, redirect: 'error' },
      { path: '/planes', app: false, plans: true, redirect: 'follow' },
      { path: '/app', app: true, plans: false, redirect: 'follow' },
      { path: '/app/planes', app: true, plans: false, redirect: 'error' },
      { path: '/app/login', app: true, plans: false, redirect: 'error' },
    ];
    for (const check of checks) {
      for (const pass of ['directa', 'recarga']) {
        const response = await fetch(new URL(check.path, base), { signal: AbortSignal.timeout(15000), redirect: check.redirect });
        const html = response.ok ? await response.text() : '';
        const appOk = /<div[^>]+id=["']root["']/i.test(html);
        const pageOk = response.ok && /<html[\s>]/i.test(html) && /Leasy/i.test(html)
          && (check.app ? appOk : !appOk)
          && (!check.plans || /Planes/i.test(html));
        if (check.path === '/app' && pass === 'directa') appHtml = html;
        process.stdout.write(`Carga ${pass} GET ${check.path}: HTTP ${response.status}; ${pageOk ? 'OK' : 'respuesta inesperada'}.\n`);
        if (!pageOk) return false;
      }
    }

    const bundles = [...appHtml.matchAll(/(?:src|href)=["'](\/app\/assets\/[^"']+\.(?:js|css))(?:\?[^"']*)?["']/g)].map((match) => match[1]);
    const bundleOk = bundles.some((asset) => asset.endsWith('.js')) && bundles.some((asset) => asset.endsWith('.css'));
    for (const asset of bundles) {
      const response = await fetch(new URL(asset, base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
      if (!response.ok) return false;
    }
    process.stdout.write(`Assets app /app/assets: ${bundleOk ? 'HTTP 200' : 'faltan bundles'}.\n`);
    return bundleOk;
  } catch (error) {
    process.stderr.write(`Frontend GET /: sin respuesta (${error instanceof Error ? error.name : 'error de red'}).\n`);
    return false;
  }
}

async function checkSessionRoute() {
  try {
    const response = await fetch(new URL('/api/auth/session', base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    const body = await response.json().catch(() => null);
    // Anonymous 401 is a valid response here; an HTML fallback or server error is not.
    const ok = [200, 401].includes(response.status) && body && typeof body === 'object' && !Array.isArray(body);
    process.stdout.write(`API GET /api/auth/session: HTTP ${response.status}; ${ok ? 'ruta funcional' : 'respuesta inesperada'}.\n`);
    return ok;
  } catch (error) {
    process.stderr.write(`API GET /api/auth/session: sin respuesta (${error instanceof Error ? error.name : 'error de red'}).\n`);
    return false;
  }
}

async function checkApi() {
  try {
    const root = await fetch(new URL('/api', base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    const rootBody = await root.json().catch(() => null);
    const rootOk = root.ok && rootBody?.ok === true && rootBody?.service === 'leasy-api';
    process.stdout.write(`API GET /api: HTTP ${root.status}; ${rootOk ? 'JSON OK' : 'respuesta inesperada'}.\n`);

    const api = await fetch(new URL('/api/health', base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    let health;
    try { health = await api.json(); } catch { health = null; }
    const apiOk = api.ok && health?.ok === true;
    const mysqlOk = health?.mysql === true;
    process.stdout.write(`API GET /api/health: HTTP ${api.status}; ${apiOk ? 'OK' : 'ERROR'}.\n`);
    process.stdout.write(`MySQL: ${mysqlOk ? 'conectado' : 'no conectado'}.\n`);
    const emailMode = await fetch(new URL('/api/auth/email-mode', base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    const emailJson = await emailMode.json().catch(() => null);
    const emailOk = emailMode.ok && emailJson && typeof emailJson.mode === 'string';
    process.stdout.write(`API GET /api/auth/email-mode: HTTP ${emailMode.status}; ${emailOk ? 'JSON OK' : 'respuesta inesperada'}.\n`);
    return rootOk && apiOk && mysqlOk && emailOk;
  } catch (error) {
    process.stderr.write(`API GET /api/health: sin respuesta (${error instanceof Error ? error.name : 'error de red'}).\n`);
    process.stdout.write('MySQL: estado no comprobado.\n');
    return false;
  }
}

async function checkApiRoot() {
  try {
    const response = await fetch(new URL('/api', base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    const body = await response.json().catch(() => null);
    const ok = response.ok && body?.ok === true && body?.service === 'leasy-api';
    process.stdout.write('API GET /api: HTTP ' + response.status + '; ' + (ok ? 'JSON OK' : 'respuesta inesperada') + '.\n');
    return ok;
  } catch (error) {
    process.stderr.write('API GET /api: sin respuesta (' + (error instanceof Error ? error.name : 'error de red') + ').\n');
    return false;
  }
}

const frontendOk = await checkFrontend();
const apiOk = await checkApi();
const sessionRouteOk = await checkSessionRoute();
const apiRootOk = await checkApiRoot();
process.exitCode = frontendOk && apiOk && sessionRouteOk && apiRootOk ? 0 : 1;
