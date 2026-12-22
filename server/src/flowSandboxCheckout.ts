import { randomUUID } from 'node:crypto';
import type { ResultSetHeader } from 'mysql2/promise';
import pool from './db.js';
import { createFlowSandboxClient } from './flowSandbox.js';
import { calculateQuote, fetchDailyUf, sandboxAvailable, sandboxOrigin, verifiedSandboxStatus } from './flowCheckoutPolicy.js';
export { sandboxAvailable } from './flowCheckoutPolicy.js';

function requireSandbox() {
  const origin = sandboxOrigin();
  if (!sandboxAvailable() || !origin) throw new Error('Flow sandbox no está habilitado');
  return { origin, client: createFlowSandboxClient() };
}

export class SandboxCheckoutConflict extends Error {}

function publicQuote(row: any) {
  return {
    id: String(row.id), plan: row.plan, ufDate: String(row.uf_date).slice(0, 10),
    ufValue: Number(row.uf_value), priceUf: Number(row.price_uf),
    netClp: Number(row.net_clp), vatClp: Number(row.vat_clp), totalClp: Number(row.total_clp),
    status: row.status,
  };
}

export async function createSandboxQuote(companyId: number, userId: number, plan: unknown) {
  requireSandbox();
  const uf = await fetchDailyUf();
  const quote = calculateQuote(plan, uf.value);
  const id = randomUUID();
  await pool.execute(`INSERT INTO flow_sandbox_checkouts
    (id,company_id,requested_by,plan,uf_date,uf_value,price_uf,net_clp,vat_clp,total_clp,expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE))`,
    [id, companyId, userId, quote.plan, uf.date, quote.ufValue, quote.priceUf, quote.netClp, quote.vatClp, quote.totalClp]);
  return { id, ...quote, ufDate: uf.date, status: 'quoted' };
}

export async function latestSandboxQuote(companyId: number) {
  requireSandbox();
  const [rows] = await pool.query<any[]>(`SELECT id,plan,DATE_FORMAT(uf_date,'%Y-%m-%d') uf_date,
    uf_value,price_uf,net_clp,vat_clp,total_clp,status FROM flow_sandbox_checkouts
    WHERE company_id=? ORDER BY created_at DESC,id DESC LIMIT 1`, [companyId]);
  return rows[0] ? publicQuote(rows[0]) : null;
}

export async function startSandboxCheckout(companyId: number, userId: number, email: string, id: string) {
  const { origin, client } = requireSandbox();
  const [changed] = await pool.execute<ResultSetHeader>(`UPDATE flow_sandbox_checkouts SET status='creating'
    WHERE id=? AND company_id=? AND requested_by=? AND status='quoted' AND expires_at>UTC_TIMESTAMP()`, [id, companyId, userId]);
  if (!changed.affectedRows) throw new SandboxCheckoutConflict('La cotización venció o ya fue utilizada. Crea otra.');
  try {
    const [rows] = await pool.query<any[]>('SELECT plan,total_clp FROM flow_sandbox_checkouts WHERE id=?', [id]);
    const row = rows[0];
    const payment = await client.createPayment({
      commerceOrder: id, subject: `Leasy ${row.plan} · prueba sandbox`, amount: Number(row.total_clp), email,
      confirmationUrl: origin + '/api/flow/sandbox/confirmation',
      returnUrl: origin + '/api/flow/sandbox/return',
    });
    await pool.execute(`UPDATE flow_sandbox_checkouts SET checkout_token=?,
      status=IF(status='creating','payment_pending',status) WHERE id=? AND status IN ('creating','paid','rejected','payment_pending')`,
      [payment.token, id]);
    return { checkoutUrl: payment.checkoutUrl };
  } catch (error) {
    await pool.execute("UPDATE flow_sandbox_checkouts SET status='failed' WHERE id=? AND status='creating'", [id]);
    throw error;
  }
}

export async function confirmSandboxCheckout(token: string) {
  const { client } = requireSandbox();
  // The posted token is untrusted. Fetch the authoritative status from Flow.
  const status = await client.getPaymentStatus(token);
  const id = status.commerceOrder;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new SandboxCheckoutConflict('Orden desconocida');
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<any[]>('SELECT * FROM flow_sandbox_checkouts WHERE id=? FOR UPDATE', [id]);
    const row = rows[0];
    if (!row || !['creating', 'payment_pending', 'paid', 'rejected'].includes(row.status)) {
      throw new SandboxCheckoutConflict('Orden desconocida');
    }
    const verified = verifiedSandboxStatus(status, {
      id, totalClp: Number(row.total_clp), token: row.checkout_token, receivedToken: token,
    });
    if (row.flow_order != null && Number(row.flow_order) !== verified.flowOrder) throw new SandboxCheckoutConflict('Orden incompatible');
    // Never downgrade a terminal payment when notifications arrive out of order.
    if (row.status !== 'paid' && row.status !== 'rejected') {
      await connection.execute(`UPDATE flow_sandbox_checkouts SET checkout_token=?,flow_order=?,status=?,
        paid_at=IF(?='paid',UTC_TIMESTAMP(),paid_at) WHERE id=?`,
        [token, verified.flowOrder, verified.status, verified.status, id]);
    }
    await connection.commit();
    return { id };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
