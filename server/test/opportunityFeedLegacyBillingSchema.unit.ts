import assert from 'node:assert/strict';
import { expireCompanyPlanForOpportunityFeed } from '../src/opportunityFeedService.js';
import pool from '../src/db.js';

const statements: string[] = [];
const storedPlan = { value: 'brilla' };
const legacySchema = {
  async query(sql: string) {
    statements.push(sql);
    if (/trial_ends_at|paid_until|status/.test(sql)) {
      throw Object.assign(new Error('column unavailable'), { code: 'ER_BAD_FIELD_ERROR' });
    }
    storedPlan.value = 'crece';
    return [[], []];
  },
} as any;

assert.equal(await expireCompanyPlanForOpportunityFeed(17, legacySchema), false);
assert.equal(statements.length, 1);
assert.match(statements[0], /^UPDATE company_subscriptions/);
assert.equal(storedPlan.value, 'brilla', 'missing columns must leave the stored plan unchanged');

const currentSchema = { async query() { return [[], []]; } } as any;
assert.equal(await expireCompanyPlanForOpportunityFeed(17, currentSchema), true);

const unrelatedFailure = { async query() { throw Object.assign(new Error('database offline'), { code: 'ECONNREFUSED' }); } } as any;
await assert.rejects(() => expireCompanyPlanForOpportunityFeed(17, unrelatedFailure), /database offline/);

process.stdout.write('Opportunity feed keeps the stored plan on legacy billing schemas and still propagates unrelated errors.\n');
await pool.end();
