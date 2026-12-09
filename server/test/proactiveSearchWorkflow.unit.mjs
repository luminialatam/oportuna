import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../../.github/workflows/proactive-search.yml', import.meta.url), 'utf8');
const missingTokenGuard = workflow.match(/if \[\[ -z "\$SYNC_API_TOKEN" \]\]; then([\s\S]*?)\n\s*fi/);
assert.ok(missingTokenGuard, 'workflow must explicitly guard the required token');
assert.match(missingTokenGuard[1], /::error::/);
assert.match(missingTokenGuard[1], /exit 1/);
assert.doesNotMatch(missingTokenGuard[1], /exit 0/, 'a skipped production run must not be reported as success');

assert.match(workflow, /if \[\[ "\$status" != "200" \]\]; then[\s\S]*?exit 1/);
assert.match(workflow, /result\.failed !== 0 \|\| result\.locked === true/);
assert.match(workflow, /process\.exit\(1\)/, 'failed or locked search passes must fail the Actions job');
assert.doesNotMatch(workflow, /^\s*echo\s+.*\$\{SYNC_API_TOKEN\}/m, 'workflow must not print the token value');

console.log('PASS proactive-search workflow fails closed on missing credentials, HTTP errors, failed profiles, or lock contention.');
