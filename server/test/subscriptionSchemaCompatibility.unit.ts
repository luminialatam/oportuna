import assert from 'node:assert/strict';
import { getCompanyPlanSummary } from '../src/subscriptionService.js';
import pool from '../src/db.js';

const calls: string[] = [];
const legacySchema = {
  async query(sql: string) {
    calls.push(sql);
    if (sql.startsWith('UPDATE company_subscriptions')) throw Object.assign(new Error('column missing'), { code: 'ER_BAD_FIELD_ERROR' });
    if (sql.startsWith('SELECT plan FROM company_subscriptions')) return [[{ plan: 'escala' }], []];
    if (sql.includes('SELECT billing_period')) throw Object.assign(new Error('column missing'), { code: 'ER_BAD_FIELD_ERROR' });
    if (sql.includes('COUNT')) return [[{ total: 2 }], []];
    throw new Error(`Unexpected query in compatibility test: ${sql}`);
  },
} as any;

const summary = await getCompanyPlanSummary(42, legacySchema);
assert.equal(summary.plan.id, 'escala');
assert.equal(summary.billingSchemaAvailable, false);
assert.equal(summary.billingStatus, 'unknown');
assert.deepEqual(summary.usage, {
  activeUsers: 2,
  pendingInvitations: 2,
  analysesMonthly: 2,
  trackedOpportunities: 2,
  recommendationsWeekly: 2,
});
assert.equal(calls.filter((sql) => sql.startsWith('UPDATE')).length, 1, 'expiry attempt fails before any state change on the legacy schema');
process.stdout.write('Subscription schema compatibility passed; stored plan is preserved and billing status remains unknown.\\n');
await pool.end();
