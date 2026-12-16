import { pathToFileURL } from 'node:url';

export async function probeLeasy(origin, fetchImpl = fetch) {
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.username || base.password) throw new Error('Se requiere un origen HTTPS sin credenciales.');
  const checks = [
    ['/api/health', (body, type) => type.includes('application/json') && body?.ok === true && body?.mysql === true],
    ['/api/auth/email-mode', (body, type) => type.includes('application/json') && typeof body?.mode === 'string'],
    ['/app', (body, type) => type.includes('text/html') && typeof body === 'string' && /id=["']root["']/.test(body) && /\/app\/assets\/[^"']+\.js/.test(body)],
  ];
  const results = [];
  for (const [path, valid] of checks) {
    const start = performance.now();
    let status = null;
    let outcome = 'network_error';
    try {
      const response = await fetchImpl(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(20000) });
      status = response.status;
      const type = response.headers.get('content-type')?.toLowerCase() ?? '';
      if (!response.ok) {
        outcome = 'http_error';
        await response.body?.cancel();
      } else {
        const body = type.includes('application/json') ? await response.json() : await response.text();
        outcome = valid(body, type) ? 'ok' : 'invalid_contract';
      }
    } catch (error) {
      outcome = ['TimeoutError', 'AbortError'].includes(error?.name) ? 'timeout' : 'network_or_body_error';
    }
    results.push({ path, status, outcome, durationMs: Math.round(performance.now() - start) });
  }
  return { checkedAt: new Date().toISOString(), ok: results.every((r) => r.outcome === 'ok'), results };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const report = await probeLeasy(process.env.LEASY_PROBE_ORIGIN || 'https://leasy.cl');
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  process.exitCode = report.ok ? 0 : 1;
}
