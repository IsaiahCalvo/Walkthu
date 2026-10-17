// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {analyzeRecords,sameDecisions} from './analysis-core';
import {authoredStream} from './analysis-fixtures';

test('all601 raw witnesses remain checked after permanently retired gate prefix',async()=>{
 const f=authoredStream({retireAt:4});let raw=0;
 const r=await analyzeRecords(f.records(),{...f,onRawVerified(v){raw++;assert(Object.isFrozen(v));assert(Object.isFrozen(v.nativeContext));}});
 assert.equal(raw,601);assert.equal(r.summary.rawCurrentProofVerified,601);assert.equal(r.summary.policyEvaluated,5);assert.equal(r.summary.policyRetiredRows,596);
 assert.equal(r.summary.candidates,1);assert.equal(r.summary.nativeFullRetirementVerified,true);assert.equal(r.summary.policyFullRetirementVerified,false);
 assert(r.decisions.slice(5).every(x=>x.policy==='retired'&&x.candidate===null));
});
test('saved prefix consumer agrees without another estimator or false native close',async()=>{
 const f=authoredStream({retireAt:4}),whole=await analyzeRecords(f.records(),f),prefix=await analyzeRecords(f.records(),{...f,limit:8});
 assert(sameDecisions(prefix.decisions,whole.decisions.slice(0,8)));assert.equal(prefix.summary.nativeFullRetirementVerified,false);
});
test('independent actual process mismatch rejects before first frame',async()=>{
 const f=authoredStream();await assert.rejects(analyzeRecords(f.records(),{...f,admission:{...f.admission,actualProcessId:999}}));
});
test('independent actual executable mismatch rejects before first frame',async()=>{
 const f=authoredStream();await assert.rejects(analyzeRecords(f.records(),{...f,admission:{...f.admission,elfSha256:'f'.repeat(64)}}));
});
test('first later input is not manufactured from returned consumption',async()=>{
 const f=authoredStream();f.fixture.frames[1].pump_batches[0][0][0]=String(BigInt(f.fixture.frames[1].source_ns)+BigInt('20000000'));
 await assert.rejects(analyzeRecords(f.records(),{...f,limit:8}),/independent-first-later/);
});
test('changed submitted packed-gray identity cannot be accepted',async()=>{
 const f=authoredStream();f.fixture.frames[1].gray.sha256='f'.repeat(64);
 await assert.rejects(analyzeRecords(f.records(),{...f,limit:8}),/actual-owned-gray/);
});
test('pump must retain exact submit bytes despite equivalent decoded keys',async()=>{
 const f=authoredStream({mutatePump(i,e){if(i===1){e.frontend_witness.body_utf8+=' ';e.frontend_witness.sha256=createHash('sha256').update(e.frontend_witness.body_utf8).digest('hex');}}});
 await assert.rejects(analyzeRecords(f.records(),{...f,limit:8}),/original-submit-witness/);
});
test('later retired-policy row still rejects a foreign current source epoch',async()=>{
 const f=authoredStream({retireAt:4,mutate(i,d){if(i===6)d.frame_epoch='foreign';}});
 await assert.rejects(analyzeRecords(f.records(),{...f,limit:8}));
});
test('later retired-policy row still rejects broken native receipt ordering',async()=>{
 const f=authoredStream({retireAt:4,mutate(i,d){if(i===6)d.receipt_steady_ns='0';}});
 await assert.rejects(analyzeRecords(f.records(),{...f,limit:8}),/monotone-receipt/);
});
test('complete raw601 requires actual final native retirement',async()=>{
 const f=authoredStream({retireAt:4,missingClose:true});await assert.rejects(analyzeRecords(f.records(),f));
});
test('unknown raw finite state is never converted to a carry pose after policy loss',async()=>{
 const f=authoredStream({retireAt:4,mutate(i,d){if(i===6){d.finite=false;d.position=null;d.quaternion_wxyz=null;}}});
 const r=await analyzeRecords(f.records(),{...f,limit:8});assert.equal(r.samples[6].eligible,false);assert.equal(r.samples[6].position,null);
});
test('old ABI1 pump cannot borrow new witness or claim qualification',async()=>{
 const f=authoredStream({mutatePump(i,e){if(i===1){delete e.frontend_witness;e.protocol='walkthu-native-jni-batch/v1';}}});
 await assert.rejects(analyzeRecords(f.records(),{...f,limit:8}));
});
test('decision callback cannot revive a retired row or inject carry coordinates',async()=>{
 const f=authoredStream({retireAt:4});
 const r=await analyzeRecords(f.records(),{...f,limit:8,onDecision(d){if(d.index===6){try{(d as any).eligible=true;}catch{}try{(d as any).candidate={xM:999,yM:999,upM:999};}catch{}}}});
 assert(Object.isFrozen(r.decisions[6]));assert.equal(r.decisions[6].eligible,false);assert.equal(r.samples[6].position,null);
});
