import test from 'node:test';
import assert from 'node:assert/strict';
import { assessBatch, RUNS, runsForSegment, canResumeInterrupted, incrementalRunId } from '../../scripts/runLeasyDataLoop.mjs';

test('the loop has a fixed maximum of four batches', () => {
  assert.equal(RUNS.length,4);
  assert.equal(new Set(RUNS).size,4);
});
test('transient failures are recorded without replay', () => {
  assert.equal(assessBatch([{state:'completed'},{state:'failed',error:'HTTP_500'}]).ok,true);
  assert.equal(assessBatch(Array.from({length:11},()=>({state:'failed',error:'HTTP_500'}))).ok,false);
  assert.equal(assessBatch(Array.from({length:10},()=>({state:'failed',error:'HTTP_500'}))).ok,true);
  assert.equal(assessBatch([{state:'failed',error:'HTTP_401'}]).ok,false);
  assert.equal(assessBatch([{state:'failed',error:'API_ERROR'},{state:'failed',error:'HTTP_500'}]).ok,true);
  assert.equal(assessBatch([{state:'failed',error:'API_ERROR'},{state:'failed',error:'API_ERROR'}]).ok,false);
});
test('only known unexecuted slots can be resumed', () => {
  assert.equal(assessBatch([{state:'skipped',error:'NOT_EXECUTED'}]).unfinished,true);
  assert.equal(assessBatch([{state:'skipped',error:'NO_LONGER_ELIGIBLE'}]).unfinished,false);
  assert.equal(assessBatch([{state:'uncertain'}]).ok,false);
  assert.equal(assessBatch([{state:'uncertain',error:'INTERRUPTED'}]).ok,true);
  assert.equal(assessBatch(Array.from({length:3},()=>({state:'uncertain',error:'INTERRUPTED'}))).ok,true);
  assert.equal(assessBatch(Array.from({length:4},()=>({state:'uncertain',error:'INTERRUPTED'}))).ok,false);
  assert.equal(assessBatch([{state:'reserved'}]).ok,false);
  assert.equal(assessBatch([{state:'skipped',error:'QUOTA_BLOCKED'}]).ok,false);
});

test('continuation segments are bounded and do not overlap', () => {
  const runs = Array.from({length:10}, (_,i)=>runsForSegment(i+1)).flat();
  assert.equal(runs.length,40);
  assert.equal(new Set(runs).size,40);
  assert.equal(runs.at(-1),'leasy-quality-loop-v4-40');
  assert.throws(()=>runsForSegment(11));
});

test('resume requires a single quarantined interruption and is bounded', () => {
  const rows = [{state:'uncertain',error:'INTERRUPTED'},{state:'skipped',error:'NOT_EXECUTED'}];
  const assessment = assessBatch(rows);
  assert.equal(canResumeInterrupted(assessment,rows,0),true);
  assert.equal(canResumeInterrupted(assessment,rows,4),false);
  assert.equal(canResumeInterrupted(assessBatch([{state:'failed',error:'HTTP_401'}]),rows,0),false);
});

test('daily runs use one stable UTC identifier per day', () => {
  assert.equal(incrementalRunId(new Date('2027-01-01T23:59:59Z')), 'leasy-incremental-20270101');
  assert.equal(incrementalRunId(new Date('2027-01-02T00:00:00Z')), 'leasy-incremental-20270102');
});
