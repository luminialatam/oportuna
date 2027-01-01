// Manual production workflow only. No retries, redirects or credential logging.
const token = process.env.SYNC_API_TOKEN?.trim();
const mode = process.env.LEASY_PILOT_MODE;
const run = process.env.LEASY_PILOT_RUN || 'leasy-quality-loop-v1';
const daily = /^leasy-incremental-\d{8}$/.test(run);
const controlled = run.startsWith('leasy-quality-loop-v4-') || daily;
const limits = { 'leasy-quality-loop-v1': 10, 'leasy-quality-loop-v2': 25, 'leasy-quality-loop-v3': 100, 'leasy-quality-loop-v4-1': 100, 'leasy-quality-loop-v4-2': 100, 'leasy-quality-loop-v4-3': 100, 'leasy-quality-loop-v4-4': 100, 'leasy-quality-loop-v4-5': 100, 'leasy-quality-loop-v4-6': 100, 'leasy-quality-loop-v4-7': 100, 'leasy-quality-loop-v4-8': 100, 'leasy-quality-loop-v4-9': 100, 'leasy-quality-loop-v4-10': 100, 'leasy-quality-loop-v4-11': 100, 'leasy-quality-loop-v4-12': 100, 'leasy-quality-loop-v4-13': 100, 'leasy-quality-loop-v4-14': 100, 'leasy-quality-loop-v4-15': 100, 'leasy-quality-loop-v4-16': 100, 'leasy-quality-loop-v4-17': 100, 'leasy-quality-loop-v4-18': 100, 'leasy-quality-loop-v4-19': 100, 'leasy-quality-loop-v4-20': 100, 'leasy-quality-loop-v4-21': 100, 'leasy-quality-loop-v4-22': 100, 'leasy-quality-loop-v4-23': 100, 'leasy-quality-loop-v4-24': 100, 'leasy-quality-loop-v4-25': 100, 'leasy-quality-loop-v4-26': 100, 'leasy-quality-loop-v4-27': 100, 'leasy-quality-loop-v4-28': 100, 'leasy-quality-loop-v4-29': 100, 'leasy-quality-loop-v4-30': 100, 'leasy-quality-loop-v4-31': 100, 'leasy-quality-loop-v4-32': 100, 'leasy-quality-loop-v4-33': 100, 'leasy-quality-loop-v4-34': 100, 'leasy-quality-loop-v4-35': 100, 'leasy-quality-loop-v4-36': 100, 'leasy-quality-loop-v4-37': 100, 'leasy-quality-loop-v4-38': 100, 'leasy-quality-loop-v4-39': 100, 'leasy-quality-loop-v4-40': 100 };
if (!token || !['inspect','run','resume','recover','search','audit'].includes(mode) || (!Object.hasOwn(limits, run) && !daily) || (mode === 'resume' && !['leasy-quality-loop-v2','leasy-quality-loop-v3'].includes(run) && !controlled)) {
  console.error('Missing protected credential or invalid mode.');
  process.exit(1);
}
async function call(action, slot) {
  let response;
  try {
    response = await fetch('https://leasy.cl/api/internal/controlled-data-pilot'+(action === 'status' ? '-status' : ''), {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(120000),
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:JSON.stringify({action,run,...(slot == null ? {} : {slot})}),
    });
  } catch { throw new Error('Transport failure for '+action+'; no retry.'); }
  if (!response.ok) throw new Error('HTTP '+response.status+' for '+action+'; no retry.');
  try { return await response.json(); } catch { throw new Error('Invalid JSON for '+action+'; no retry.'); }
}
async function runAsyncSlot(slot) {
  // Start is never repeated after a lost response. Polling only reads durable state.
  try { await call('start',slot); }
  catch (error) {
    if (error instanceof Error && /^HTTP 4\d\d /.test(error.message)) throw error;
  }
  for (let attempt=0; attempt<16; attempt++) {
    await new Promise(resolve=>setTimeout(resolve,attempt === 0 ? 5000 : 15000));
    let row;
    try { row = await call('status',slot); } catch { continue; }
    if (['completed','empty','failed','skipped','uncertain'].includes(row.state)) {
      if (row.state === 'failed') row.stop = !['HTTP_500','HTTP_502','HTTP_504','API_ERROR'].includes(row.error);
      if ((row.state === 'skipped' && row.error !== 'NO_LONGER_ELIGIBLE') || row.state === 'uncertain') row.stop = true;
      return row;
    }
    if (!['reserved','running'].includes(row.state)) throw new Error('Unexpected slot state; no replay.');
  }
  throw new Error('Slot status unavailable; no replay.');
}
function log(event, data) { console.log(JSON.stringify({event,...data})); }
try {
  if (mode === 'audit') {
    log('audit',await call('audit'));
  } else if (mode === 'recover') {
    // Finish is idempotent and holds the server lock. It never requests a listing.
    log('finish',await call('finish'));
  } else if (mode === 'search') {
    log('search',await call('search'));
  } else if (mode === 'inspect') {
    log('inspect',await call('inspect'));
  } else {
    const prepared = await call(mode === 'resume' ? 'resume' : 'prepare');
    log(mode === 'resume' ? 'resume' : 'prepare',prepared);
    if (mode === 'run' && prepared.existing) throw new Error('Batch already exists; use explicit resume or inspect.');
    let failed = false;
    let transientFailures = Math.max(0, Math.min(10, Number(process.env.LEASY_PILOT_PRIOR_TRANSIENT) || 0));
    let consecutiveTransient = 0;
    let unknownFailures = Math.max(0, Math.min(1, Number(process.env.LEASY_PILOT_PRIOR_UNKNOWN) || 0));
    try {
      const slots = mode === 'resume' ? prepared.slots : Array.from({length:Math.min(daily ? 100 : limits[run],prepared.count)},(_,i)=>i);
      for (const slot of slots) {
        // Keep below the protected endpoint's 40 requests per ten minutes.
        // The API still enforces the shared daily quota and per-slot idempotency.
        if (run === 'leasy-quality-loop-v3' || controlled) await new Promise(resolve=>setTimeout(resolve,22000));
        let result;
        if (controlled) {
          result = await runAsyncSlot(slot);
        } else {
          try { result = await call('step',slot); }
          catch (error) {
            const inspected = await call('inspect');
            result = inspected.rows?.[slot];
            if (!result || !['completed','empty','failed'].includes(result.state)) throw error;
            if (result.state === 'failed') result.stop = !['HTTP_500','HTTP_502','HTTP_504','API_ERROR'].includes(result.error);
            log('step_response_lost_but_persisted',result);
          }
        }
        log('step',result);
        if (result.state === 'failed' || result.state === 'uncertain' || result.state === 'running') failed = true;
        if (controlled && result.state === 'failed') {
          if (result.error === 'API_ERROR') { if (++unknownFailures > 1) break; }
          else if (!['HTTP_500','HTTP_502','HTTP_504'].includes(result.error) || ++transientFailures > 10) break;
          else {
            if (++consecutiveTransient >= 3) break;
            // Allow the upstream service to recover before the next distinct record.
            await new Promise(resolve=>setTimeout(resolve,90000));
          }
        }
        if (result.state === 'completed' || result.state === 'empty') consecutiveTransient = 0;
        if (result.stop) break;
      }
    } finally {
      const result = await call('finish');
      log('finish',result);
      if (result.rows.some(row=>['failed','uncertain','running'].includes(row.state) || (row.state === 'skipped' && row.error !== 'NO_LONGER_ELIGIBLE'))) failed=true;
    }
    try { log('search',await call('search')); } catch { console.error('Read-only search sample unavailable.'); failed=true; }
    if (failed) process.exitCode=1;
  }
} catch(error) {
  console.error(error instanceof Error ? error.message : 'Pilot failed; no retry.');
  process.exitCode=1;
}
