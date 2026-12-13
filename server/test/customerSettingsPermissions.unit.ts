import assert from 'node:assert/strict';
import { requireCompanyRole, requirePlatformAdmin } from '../src/authMiddleware.js';

function invoke(handler: any, auth: any) {
  let status = 200; let payload: any; let nextCalled = false;
  const req = { auth } as any;
  const res = { status(value: number) { status = value; return this; }, json(value: unknown) { payload = value; return this; } } as any;
  handler(req, res, () => { nextCalled = true; });
  return { status, payload, nextCalled };
}
const clientSettings = requireCompanyRole('admin', 'collaborator', 'read_only');
for (const role of ['admin', 'collaborator', 'read_only']) {
  assert.deepEqual(invoke(clientSettings, { role, platformRole: 'user' }), { status: 200, payload: undefined, nextCalled: true });
}
assert.equal(invoke(clientSettings, { role: null, platformRole: 'admin' }).status, 403, 'platform admins must select an authorized company membership to see its update status');
assert.equal(invoke(requirePlatformAdmin, { role: 'admin', platformRole: 'user' }).status, 403, 'company administrators cannot access internal synchronization data');
assert.equal(invoke(requirePlatformAdmin, { role: null, platformRole: 'admin' }).nextCalled, true, 'platform administrators may access internal administration');
console.log('PASS: admin, collaborator, and read-only members see customer update status; only platform admins pass internal sync authorization.');
process.exit(0);
