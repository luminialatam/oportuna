const timeoutMs = 8_000;

export async function checkSharkaspSite(baseUrl, fetchImpl = fetch) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:') throw new Error('La URL de smoke test debe usar HTTPS.');
  const request = (path) => fetchImpl(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
  const publicRoot = await request('/');
  if (!publicRoot.ok) throw new Error(`GET / respondió HTTP ${publicRoot.status}${iisHint(publicRoot)}.`);
  const publicHtml = await publicRoot.text();
  if (!/Leasy/i.test(publicHtml) || /<div[^>]+id=["']root["']/i.test(publicHtml)) {
    throw new Error('GET / no devolvió la página pública de Leasy.');
  }
  const plans = await request('/planes');
  if (!plans.ok) throw new Error(`GET /planes respondió HTTP ${plans.status}${iisHint(plans)}.`);
  const plansHtml = await plans.text();
  if (!/Planes/i.test(plansHtml) || /<div[^>]+id=["']root["']/i.test(plansHtml)) {
    throw new Error('GET /planes no devolvió los planes públicos de Leasy.');
  }

  let appHtml = '';
  for (const route of ['/app', '/app/planes', '/app/login']) {
    const page = await request(route);
    if (!page.ok) throw new Error(`GET ${route} respondió HTTP ${page.status}${iisHint(page)}.`);
    const html = await page.text();
    if (!/<div[^>]+id=["']root["']/i.test(html)) throw new Error(`GET ${route} no devolvió el shell de la aplicación.`);
    if (route === '/app') appHtml = html;
  }
  const assets = [...appHtml.matchAll(/(?:src|href)=["'](\/app\/assets\/[^"']+\.(?:js|css))(?:\?[^"']*)?["']/gi)].map((match) => match[1]);
  if (!assets.some((asset) => asset.endsWith('.js')) || !assets.some((asset) => asset.endsWith('.css'))) {
    throw new Error('El shell de /app no referencia los bundles compilados.');
  }
  for (const asset of assets) {
    const response = await request(asset);
    if (!response.ok) throw new Error(`GET ${asset} respondió HTTP ${response.status}${iisHint(response)}.`);
  }
  const health = await request('/api/health');
  if (!health.ok) throw new Error(`GET /api/health respondió HTTP ${health.status}${iisHint(health)}.`);
  if (!(health.headers.get('content-type') ?? '').includes('application/json')) throw new Error('GET /api/health no devolvió JSON de Express.');
  const payload = await health.json();
  if (payload?.ok !== true || typeof payload.mysql !== 'boolean') throw new Error('La respuesta de /api/health no tiene el contrato esperado.');
  const emailMode = await request('/api/auth/email-mode');
  const emailPayload = await emailMode.json().catch(() => null);
  if (!emailMode.ok || typeof emailPayload?.mode !== 'string') throw new Error('GET /api/auth/email-mode no devolvió su contrato JSON.');
  return { ok: true, mysql: payload.mysql, assets: assets.length };
}

function iisHint(response) {
  return response.headers.get('server')?.toLowerCase().includes('microsoft-iis') ? ' (respuesta de IIS; la solicitud no alcanzó Express)' : '';
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const target = process.env.SHARKASP_SMOKE_URL;
  if (!target) {
    process.stderr.write('Falta SHARKASP_SMOKE_URL (URL HTTPS de la aplicación).\n');
    process.exitCode = 2;
  } else {
    try {
      const result = await checkSharkaspSite(target);
      process.stdout.write(`PASS: Leasy public / and /planes; app /app, /app/planes, /app/login; ${result.assets} assets; API and email mode available; mysql=${result.mysql}.\n`);
    } catch (error) {
      process.stderr.write(`FAIL: ${error instanceof Error ? error.message : 'fallo no clasificado'}\n`);
      process.exitCode = 1;
    }
  }
}
