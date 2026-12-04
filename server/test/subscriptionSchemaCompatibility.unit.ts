import assert from 'node:assert/strict';
import { getBillingSchemaReadiness, getCompanyPlanSummary } from '../src/subscriptionService.js';
import pool from '../src/db.js';

const calls: string[] = [];
const legacySchema = {
  async query(sql: string) {
    calls.push(sql);
    if (sql.startsWith('UPDATE company_subscriptions')) throw Object.assign(new Error('column missing'), { code: 'ER_BAD_FIELD_ERROR' });
    if (sql.startsWith('SELECT plan FROM company_subscriptions')) return [[{ plan: 'brilla' }], []];
    if (sql.includes('billing_period,status,trial_started_at')) throw Object.assign(new Error('column missing'), { code: 'ER_BAD_FIELD_ERROR' });
    if (sql.includes('company_checkout_quotes') || sql.includes('company_flow_customers')) return [[], []];
    if (sql.includes('SELECT billing_period')) throw Object.assign(new Error('column missing'), { code: 'ER_BAD_FIELD_ERROR' });
    if (sql.includes('COUNT')) return [[{ total: 2 }], []];
    throw new Error(`Unexpected query in compatibility test: ${sql}`);
  },
} as any;

const summary = await getCompanyPlanSummary(42, legacySchema);
assert.equal(summary.plan.id, 'brilla');
assert.equal(summary.billingSchemaAvailable, false);
assert.deepEqual(summary.billingSchemaMissing, ['company_subscriptions.billing_columns']);
assert.equal(summary.billingStatus, 'unknown');
assert.deepEqual(summary.usage, {
  activeUsers: 2,
  pendingInvitations: 2,
  analysesMonthly: 2,
  trackedOpportunities: 2,
  recommendationsWeekly: 2,
});
assert.equal(calls.filter((sql) => sql.startsWith('UPDATE')).length, 1, 'legacy schema only attempts a non-mutating-by-error expiry check');
const completeSchema = await getBillingSchemaReadiness({ query: async () => [[], []] } as any);
assert.deepEqual(completeSchema, { available: true, missing: [] });
const missingCardTable = await getBillingSchemaReadiness({ query: async (sql: string) => {
  if (sql.includes('company_flow_customers')) throw Object.assign(new Error('table missing'), { code: 'ER_NO_SUCH_TABLE' });
  return [[], []];
} } as any);
assert.deepEqual(missingCardTable, { available: false, missing: ['company_flow_customers'] });
process.stdout.write('Subscription schema compatibility passed; stored plan is preserved and billing status remains unknown.\n');
await pool.end();
