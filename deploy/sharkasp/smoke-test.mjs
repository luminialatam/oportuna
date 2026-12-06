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
    const page = await fetch(new URL('/', base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    const html = page.ok ? await page.text() : '';
    const publicOk = page.ok && /<html[\s>]/i.test(html) && /Leasy/i.test(html) && !/<div[^>]+id=["']root["']/i.test(html);
    process.stdout.write(`Sitio público GET /: HTTP ${page.status}; ${publicOk ? 'OK' : 'respuesta inesperada'}.\n`);

    const app = await fetch(new URL('/app', base), { signal: AbortSignal.timeout(15000), redirect: 'follow' });
    const appHtml = app.ok ? await app.text() : '';
    const appOk = app.ok && /<div[^>]+id=["']root["']/i.test(appHtml);
    process.stdout.write(`App GET /app: HTTP ${app.status}; ${appOk ? 'OK' : 'respuesta inesperada'}.\n`);
    if (!publicOk || !appOk) return false;

    for (const route of ['/app/oportunidades', '/app/suscripcion']) {
      const response = await fetch(new URL(route, base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
      const html = response.ok ? await response.text() : '';
      const ok = response.ok && /<div[^>]+id=["']root["']/i.test(html);
      process.stdout.write(`App refresh GET ${route}: HTTP ${response.status}; ${ok ? 'OK' : 'respuesta inesperada'}.\n`);
      if (!ok) return false;
    }

    const login = await fetch(new URL('/app/login', base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    const loginHtml = login.ok ? await login.text() : '';
    const loginOk = login.ok && /<div[^>]+id=["']root["']/i.test(loginHtml);
    process.stdout.write(`Acceso/registro GET /app/login: HTTP ${login.status}; ${loginOk ? 'OK' : 'respuesta inesperada'}.\n`);
    const plans = await fetch(new URL('/planes/', base), { signal: AbortSignal.timeout(15000), redirect: 'follow' });
    const plansHtml = plans.ok ? await plans.text() : '';
    const plansOk = plans.ok && /Planes/i.test(plansHtml);
    process.stdout.write(`Planes GET /planes/: HTTP ${plans.status}; ${plansOk ? 'OK' : 'respuesta inesperada'}.\n`);
    if (!loginOk || !plansOk) return false;

    const deep = await fetch(new URL('/app/suscripcion', base), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    const deepHtml = deep.ok ? await deep.text() : '';
    const deepOk = deep.ok && /<div[^>]+id=["']root["']/i.test(deepHtml);
    process.stdout.write(`App refresh GET /app/suscripcion: HTTP ${deep.status}; ${deepOk ? 'OK' : 'respuesta inesperada'}.\n`);
    if (!deepOk) return false;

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
    return rootOk && apiOk && mysqlOk;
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
