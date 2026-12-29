// Manual production workflow only. No retries, redirects or credential logging.
const token = process.env.SYNC_API_TOKEN?.trim();
const mode = process.env.LEASY_PILOT_MODE;
const run = process.env.LEASY_PILOT_RUN || 'leasy-quality-loop-v1';
const limits = { 'leasy-quality-loop-v1': 10, 'leasy-quality-loop-v2': 25 };
if (!token || !['inspect','run'].includes(mode) || !Object.hasOwn(limits, run)) {
  console.error('Missing protected credential or invalid mode.');
  process.exit(1);
}
async function call(action, slot) {
  let response;
  try {
    response = await fetch('https://leasy.cl/api/internal/controlled-data-pilot', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(120000),
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:JSON.stringify({action,run,...(slot == null ? {} : {slot})}),
    });
  } catch { throw new Error('Transport failure for '+action+'; no retry.'); }
  if (!response.ok) throw new Error('HTTP '+response.status+' for '+action+'; no retry.');
  try { return await response.json(); } catch { throw new Error('Invalid JSON for '+action+'; no retry.'); }
}
function log(event, data) { console.log(JSON.stringify({event,...data})); }
try {
  if (mode === 'inspect') {
    log('inspect',await call('inspect'));
  } else {
    const prepared = await call('prepare');
    log('prepare',prepared);
    let failed = false;
    try {
      for (let slot=0; slot<Math.min(limits[run],prepared.count); slot++) {
        const result = await call('step',slot);
        log('step',result);
        if (result.state === 'failed' || result.state === 'uncertain' || result.state === 'running') failed = true;
        if (result.stop) break;
      }
    } finally {
      const result = await call('finish');
      log('finish',result);
      if (result.rows.some(row=>['failed','uncertain','running','skipped'].includes(row.state))) failed=true;
    }
    try { log('search',await call('search')); } catch { console.error('Read-only search sample unavailable.'); failed=true; }
    if (failed) process.exitCode=1;
  }
} catch(error) {
  console.error(error instanceof Error ? error.message : 'Pilot failed; no retry.');
  process.exitCode=1;
}
