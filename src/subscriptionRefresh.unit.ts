import assert from 'node:assert/strict';
import { subscriptionRefreshDelay } from './subscriptionRefresh';

assert.equal(subscriptionRefreshDelay(Number.NaN, 0), null, 'missing/invalid expiry does not schedule a loop');
assert.equal(subscriptionRefreshDelay(90_000, 0), 91_000, 'a nearby expiration refreshes just after the deadline');
assert.equal(subscriptionRefreshDelay(0, 10_000), 1_000, 'an elapsed expiration is checked promptly');
assert.equal(subscriptionRefreshDelay(30 * 24 * 60 * 60 * 1000, 0), 2_147_000_000, 'long trial periods are capped below the browser timer overflow');
console.log('Subscription refresh timer safely handles missing, elapsed, near and long expirations.');
