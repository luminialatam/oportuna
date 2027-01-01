import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

export function runsForSegment(segment) {
  if (!Number.isInteger(segment) || segment < 1 || segment > 10) throw new Error('Invalid segment');
  return Array.from({length:4}, (_,i) => 'leasy-quality-loop-v4-' + ((segment-1)*4+i+1));
}
export const RUNS = runsForSegment(1);
export function incrementalRunId(date = new Date()) {
  return 'leasy-incremental-' + date.toISOString().slice(0,10).replace(/-/g,'');
}
export function assessBatch(rows) {
  if (!Array.isArray(rows) || rows.length > 100) return { ok:false, reason:'INVALID_ROWS' };
  const failures = rows.filter(r => r.state === 'failed');
  const unknown = failures.filter(r => r.error === 'API_ERROR').length;
  const transient = failures.filter(r => ['HTTP_500','HTTP_502','HTTP_504'].includes(r.error)).length;
  if (unknown > 1 || transient > 10 || unknown + transient !== failures.length)
    return { ok:false, reason:'FAILURE_THRESHOLD', failures:failures.length };
  if (rows.filter(r => r.state === 'uncertain' && r.error === 'INTERRUPTED').length > 3
    || rows.some(r => !['completed','empty','failed','skipped'].includes(r.state) && !(r.state === 'uncertain' && r.error === 'INTERRUPTED')
    || (r.state === 'skipped' && !['NOT_EXECUTED','NO_LONGER_ELIGIBLE'].includes(r.error))))
    return { ok:false, reason:'UNCERTAIN_OR_BLOCKED', failures:failures.length };
  return { ok:true, failures:failures.length, unfinished:rows.some(r => r.state === 'skipped' && r.error === 'NOT_EXECUTED'),
    completed:rows.filter(r => r.state === 'completed' || r.state === 'empty').length };
}

export function canResumeInterrupted(assessment, rows, attempts) {
  return assessment.ok && assessment.unfinished && attempts < 4
    && rows.filter(r => r.state === 'uncertain' && r.error === 'INTERRUPTED').length <= 3;
}

function child(run, mode, priorUnknown = 0, priorTransient = 0) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['scripts/runLeasyControlledPilot.mjs'], {
      env:{ ...process.env, LEASY_PILOT_RUN:run, LEASY_PILOT_MODE:mode, LEASY_PILOT_PRIOR_UNKNOWN:String(priorUnknown), LEASY_PILOT_PRIOR_TRANSIENT:String(priorTransient) }, stdio:['ignore','pipe','pipe']
    });
    const events = {};
    const lines = createInterface({ input:proc.stdout });
    lines.on('line', line => {
      try {
        const event = JSON.parse(line);
        events[event.event] = event;
        if (mode !== 'inspect' && event.event === 'step')
          console.log(JSON.stringify({ run, event:'step', code:event.code, state:event.state, error:event.error ?? null }));
      } catch { /* Only structured output is used. */ }
    });
    let stderr = '';
    proc.stderr.on('data', chunk => { if (stderr.length < 1024) stderr += String(chunk).slice(0,1024); });
    proc.on('error', reject);
    proc.on('close', code => {
      if (code && mode === 'audit') {
        const safe = stderr.match(/HTTP \d{3} for audit|Transport failure for audit|Invalid JSON for audit|Missing protected credential or invalid mode/);
        console.error('Audit failed: ' + (safe?.[0] || 'unclassified'));
      }
      resolve({ code, events });
    });
  });
}

async function recoverFinish(run) {
  for (let attempt=0; attempt<3; attempt++) {
    const recovery = await child(run, 'recover');
    if (recovery.code === 0 && Array.isArray(recovery.events.finish?.rows)) return recovery.events.finish;
    if (attempt < 2) await new Promise(resolve=>setTimeout(resolve,90000));
  }
  throw new Error('Unable to recover durable finish: ' + run);
}

async function main() {
  if (!process.env.SYNC_API_TOKEN?.trim()) throw new Error('Missing protected credential');
  const requestedMode = process.env.LEASY_LOOP_MODE || 'run';
  if (!['inspect','run','reconcile','daily'].includes(requestedMode)) throw new Error('Invalid loop mode');
  const daily = requestedMode === 'daily';
  const mode = daily ? 'run' : requestedMode;
  const segment = daily ? 0 : Number(process.env.LEASY_LOOP_SEGMENT || 1);
  const runs = daily ? [incrementalRunId()] : runsForSegment(segment);
  if (mode === 'reconcile') {
    const targetRun = 'leasy-quality-loop-v4-6';
    const targetCode = '1057489-388-LP26';
    const audit = (await child(targetRun,'audit')).events.audit;
    if (!audit || audit.unavailable?.length) throw new Error('Audit unavailable');
    const running = audit.running ?? [];
    const runningCount = audit.groups.filter(r=>r.state === 'running').reduce((n,r)=>n+r.count,0);
    if (runningCount) {
      if (runningCount !== 1 || running.length !== 1 || running[0].code !== targetCode
        || running[0].pilotState !== 'uncertain' || !running[0].interrupted) throw new Error('Unexpected running state');
      const inspection = (await child(targetRun,'inspect')).events.inspect;
      if (!inspection?.rows?.some(r=>r.code === targetCode && r.state === 'uncertain' && r.error === 'INTERRUPTED')
        || inspection.rows.some(r=>['running','reserved'].includes(r.state))) throw new Error('Target batch not safely closed');
      const closed = await child(targetRun,'recover');
      if (closed.code !== 0 || !closed.events.finish) throw new Error('Reconciliation failed');
    }
    const after = (await child(targetRun,'audit')).events.audit;
    if (!after || after.unavailable?.length || after.groups.some(r=>r.state === 'running' && r.count > 0))
      throw new Error('Running state remains unverified');
    console.log(JSON.stringify({event:'reconciliation_audit',groups:after.groups,running:after.running}));
    for (const run of runsForSegment(10).slice(0,3)) {
      const sample = (await child(run,'search')).events.search;
      if (!sample?.available) throw new Error('Search sample unavailable: ' + run);
      console.log(JSON.stringify({event:'search_validation',run,code:sample.code,exactCodeFound:sample.exactCodeFound,
        thematicFirstPage:sample.inFirstPage,themeTotal:sample.total}));
      if (!sample.exactCodeFound) throw new Error('Exact code not found: ' + run);
    }
    console.log(JSON.stringify({event:'reconciliation_complete'}));
    return;
  }
  if (mode === 'run' && segment === 10) {
    const audit = await child(runs[0], 'audit');
    if (!audit.events.audit) throw new Error('Read-only audit unavailable');
    console.log(JSON.stringify(audit.events.audit));
  }
  for (const run of runs) {
    let resumptions = 0;
    while (true) {
    const inspection = await child(run, 'inspect');
    if (inspection.code !== 0 || !Array.isArray(inspection.events.inspect?.rows)) throw new Error('Inspection failed: ' + run);
    let rows = inspection.events.inspect.rows;
    if (mode === 'run' && rows.some(r=>['reserved','running'].includes(r.state))) {
      const recovered = await recoverFinish(run);
      rows = recovered.rows;
      console.log(JSON.stringify({event:'recovered_finish', run, total:rows.length}));
    }
    const prior = assessBatch(rows);
    if (mode === 'inspect') {
      console.log(JSON.stringify({ event:'inspection', run, ...prior, total:rows.length,
        exceptions:rows.filter(r => !['completed','empty'].includes(r.state)).map(r => ({ code:r.code, state:r.state, error:r.error })) }));
      break;
    }
    if (!prior.ok) throw new Error(prior.reason + ': ' + run);
    if (rows.length && !prior.unfinished) {
      console.log(JSON.stringify({ event:'already_finished', run, ...prior }));
      break;
    }
    const result = await child(run, rows.length ? 'resume' : 'run', rows.filter(r => r.state === 'failed' && r.error === 'API_ERROR').length, rows.filter(r => r.state === 'failed' && ['HTTP_500','HTTP_502','HTTP_504'].includes(r.error)).length);
    let finish = result.events.finish;
    if (!finish || !Array.isArray(finish.rows)) {
      finish = await recoverFinish(run);
      if (!finish.rows.length) throw new Error('No durable batch to recover: ' + run);
      console.log(JSON.stringify({event:'recovered_finish', run, total:finish.rows.length}));
    }
    const assessment = assessBatch(finish.rows);
    console.log(JSON.stringify({ event:'batch_result', run, ...assessment, exceptions:finish.rows.filter(r=>!['completed','empty'].includes(r.state)).map(r=>({code:r.code,state:r.state,error:r.error})), quota:finish.after?.quota, counts:finish.after?.counts }));
    if (!finish.rows.length) {
      console.log(JSON.stringify({event:'loop_exhausted', segment, run}));
      if (segment === 10) {
        const audit = await child(runs[0], 'audit');
        if (!audit.events.audit) throw new Error('Final read-only audit unavailable');
        console.log(JSON.stringify(audit.events.audit));
      }
      return;
    }
    if (!assessment.ok) throw new Error('Batch needs review: ' + run);
    if (assessment.unfinished) {
      if (!canResumeInterrupted(assessment, finish.rows, resumptions)) throw new Error('Unfinished batch needs review: ' + run);
      resumptions++;
      console.log(JSON.stringify({event:'resume_unexecuted', run, resumptions}));
      await new Promise(resolve=>setTimeout(resolve,90000));
      continue;
    }
    if (!result.events.search?.available) {
      const check = await child(run, 'search');
      if (!check.events.search?.available) throw new Error('Read-only search check unavailable: ' + run);
      result.events.search = check.events.search;
    }
    if (result.events.search?.available) {
      const sample = result.events.search;
      console.log(JSON.stringify({event:'search_sample',run,code:sample.code,total:sample.total,inFirstPage:sample.inFirstPage}));
    }
    break;
    }
  }
  if (mode === 'run' && segment === 10) {
    const audit = await child(runs[0], 'audit');
    if (!audit.events.audit) throw new Error('Final read-only audit unavailable');
    console.log(JSON.stringify(audit.events.audit));
  }
  console.log(JSON.stringify({ event:mode === 'inspect' ? 'inspection_complete' : 'loop_complete', segment, batches:runs.length, maxRecords:daily ? 100 : 400 }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
