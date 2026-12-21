import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { chileDate } from '../src/flowCheckoutPolicy.js';

// This test creates and removes fixture tables. Permit only GitHub's disposable service.
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.DB_HOST !== '127.0.0.1' ||
  process.env.DB_NAME !== 'oportuna_ci' || process.env.DB_USER !== 'root' ||
  process.env.DB_PASSWORD !== '' || process.env.APP_ENV !== 'development') {
  throw new Error('La prueba requiere el MySQL aislado de CI');
}
const connection = await mysql.createConnection({
  host: '127.0.0.1', port: Number(process.env.DB_PORT || 3306),
  user: 'root', password: '', database: 'oportuna_ci', timezone: 'Z',
});
const created: string[] = [];
const originalFetch = globalThis.fetch;
try {
  const [existing] = await connection.query<any[]>(
    "SELECT TABLE_NAME name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('companies','app_users','flow_sandbox_checkouts')",
  );
  assert.equal(existing.length, 0, 'el esquema CI debe estar libre de tablas de prueba');
  await connection.execute('CREATE TABLE companies (id BIGINT UNSIGNED PRIMARY KEY) ENGINE=InnoDB');
  created.push('companies');
  await connection.execute('CREATE TABLE app_users (id BIGINT UNSIGNED PRIMARY KEY) ENGINE=InnoDB');
  created.push('app_users');
  const migration = await readFile(new URL('../migrations/030_flow_sandbox_checkouts.sql', import.meta.url), 'utf8');
  await connection.query(migration);
  created.push('flow_sandbox_checkouts');
  await connection.execute('INSERT INTO companies VALUES (1),(2)');
  await connection.execute('INSERT INTO app_users VALUES (1)');

  Object.assign(process.env, {
    FLOW_SANDBOX_ENABLED: 'true', FLOW_SANDBOX_API_KEY: 'fixture-key',
    FLOW_SANDBOX_SECRET_KEY: 'fixture-secret', FLOW_SANDBOX_PUBLIC_URL: 'https://qa.example.invalid',
  });
  let order = '';
  let amount = 0;
  let status = 1;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'mindicador.cl') {
      const date = chileDate(new Date());
      return Response.json({ codigo: 'uf', serie: [{ fecha: date + 'T12:00:00Z', valor: 40000 }] });
    }
    assert.equal(url.origin, 'https://sandbox.flow.cl');
    if (url.pathname.endsWith('/payment/create')) {
      const form = init?.body as URLSearchParams;
      order = form.get('commerceOrder')!;
      amount = Number(form.get('amount'));
      return Response.json({ token: 'fixture-token', url: 'https://sandbox.flow.cl/app/web/pay.php' });
    }
    return Response.json({ commerceOrder: order, amount, currency: 'CLP', flowOrder: 123, status });
  };
  const service = await import('../src/flowSandboxCheckout.js');
  const { default: pool } = await import('../src/db.js');
  try {
    const quote = await service.createSandboxQuote(1, 1, 'escala');
    assert.equal(quote.totalClp, 57120);
    await assert.rejects(service.startSandboxCheckout(2, 1, 'test@example.com', quote.id));
    const checkout = await service.startSandboxCheckout(1, 1, 'test@example.com', quote.id);
    assert.equal(new URL(checkout.checkoutUrl).origin, 'https://sandbox.flow.cl');
    await assert.rejects(service.startSandboxCheckout(1, 1, 'test@example.com', quote.id));
    await service.confirmSandboxCheckout('fixture-token');
    assert.equal((await service.latestSandboxQuote(1))?.status, 'payment_pending');
    status = 2;
    await service.confirmSandboxCheckout('fixture-token');
    await service.confirmSandboxCheckout('fixture-token');
    status = 1;
    await service.confirmSandboxCheckout('fixture-token');
    assert.equal((await service.latestSandboxQuote(1))?.status, 'paid');
    assert.equal(await service.latestSandboxQuote(2), null);
    await assert.rejects(service.confirmSandboxCheckout('wrong-token'));
    console.log('PASS isolated Flow sandbox quote, checkout, confirmation and replay');
  } finally { await pool.end(); }
} finally {
  globalThis.fetch = originalFetch;
  for (const table of created.reverse()) await connection.query('DROP TABLE `' + table + '`');
  await connection.end();
}
