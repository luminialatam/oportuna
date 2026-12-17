import assert from 'node:assert/strict';
import pool from '../src/db.js';
import { evaluateAlertsForCompany } from '../src/alertService.js';

const now = new Date('2026-12-17T12:00:00Z');
const due = new Date(now.getTime() + 2 * 3600_000);
const opportunities = Array.from({ length: 205 }, (_, i) => ({
  id: i + 1, codigo_externo: `SIM-${i + 1}`, estado: 'saved', nombre: 'Prueba', fecha_cierre: due,
}));
const dates = opportunities.map(o => ({ id: o.id, tracking_id: o.id, label: 'Revisión', due_at: due, completed: 0, codigo_externo: o.codigo_externo, nombre: o.nombre }));
const alerts = opportunities.map(o => ({ id: o.id, opportunity_id: o.id, alert_type: 'closing_24h', alert_key: `closing:${o.id}:2025-01-01T00:00:00.000Z:24h`, dismissed: false }));
const originalQuery = pool.query;
const originalExecute = pool.execute;
const inserts: number[] = [];
const updates: number[] = [];
(pool as any).query = async (sql: string, values: unknown[]) => {
  assert.deepEqual(values, [77]);
  if (sql.includes('FROM company_opportunity_tracking t JOIN')) return [opportunities, undefined];
  if (sql.includes('FROM company_opportunity_dates d')) return [dates, undefined];
  if (sql.includes('FROM company_alerts WHERE')) return [alerts.filter(a => !a.dismissed), undefined];
  throw new Error('Unexpected query');
};
(pool as any).execute = async (sql: string, values: any[]) => {
  if (sql.includes('INSERT IGNORE')) {
    assert.equal(values.length % 7, 0);
    inserts.push(values.length / 7);
    let count = 0;
    for (let i = 0; i < values.length; i += 7) {
      assert.equal(values[i], 77);
      const key = values[i + 3];
      if (!alerts.some(a => a.alert_key === key)) {
        alerts.push({ id: alerts.length + 1, opportunity_id: values[i + 1], alert_type: values[i + 2], alert_key: key, dismissed: false });
        count++;
      }
    }
    return [{ affectedRows: count }, undefined];
  }
  if (sql.includes('UPDATE company_alerts')) {
    assert.equal(values[0], 77);
    updates.push(values.length - 1);
    for (const id of values.slice(1)) {
      const alert = alerts.find(a => a.id === id);
      if (alert) alert.dismissed = true;
    }
    return [{ affectedRows: values.length - 1 }, undefined];
  }
  throw new Error('Unexpected write');
};
try {
  const result = await evaluateAlertsForCompany(77, now);
  assert.equal(result.created, 410);
  assert.deepEqual(inserts, [100, 100, 100, 100, 10]);
  assert.deepEqual(updates, [100, 100, 5]);
  assert.equal(alerts.filter(a => a.dismissed).length, 205);
  assert.equal((await evaluateAlertsForCompany(77, now)).created, 0);
  assert.equal(updates.length, 3);
  console.log('PASS alertas por lotes, deduplicación y descarte de alertas antiguas');
} finally {
  (pool as any).query = originalQuery;
  (pool as any).execute = originalExecute;
  await pool.end();
}
