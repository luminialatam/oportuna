import test from 'node:test';
import assert from 'node:assert/strict';
import { assessBatch, RUNS } from '../../scripts/runLeasyDataLoop.mjs';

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
  assert.equal(assessBatch(Array.from({length:2},()=>({state:'uncertain',error:'INTERRUPTED'}))).ok,false);
  assert.equal(assessBatch([{state:'reserved'}]).ok,false);
  assert.equal(assessBatch([{state:'skipped',error:'QUOTA_BLOCKED'}]).ok,false);
});
