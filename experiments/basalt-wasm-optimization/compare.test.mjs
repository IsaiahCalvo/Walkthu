// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {difference} from './compare.mjs';
test('exact raw ns strings cannot round into parity',()=>{
 assert.notEqual(difference({target_ns:'9007199254740992'},{target_ns:'9007199254740993'}),null);
});
test('only the four declared host-time field names are omitted',()=>{
 assert.equal(difference({receipt_steady_ns:'1'},{receipt_steady_ns:'2'}),null);
 assert.notEqual(difference({source_receipt_ns:'1'},{source_receipt_ns:'2'}),null);
});
test('position has declared tiny numeric tolerance and no origin/scale fit',()=>{
 const row=v=>({diagnostic_output:{position:[v,0,0]}});
 assert.equal(difference(row(1),row(1+1e-9)),null);
 assert.notEqual(difference(row(1),row(2)),null);
});
test('graph and optimizer decisions/counts remain exact',()=>{
 assert.notEqual(difference({diagnostic_output:{support_count:30}},{diagnostic_output:{support_count:31}}),null);
 assert.notEqual(difference({converged:false},{converged:true}),null);
});
test('quaternion sign is not silently normalized',()=>{
 const row=v=>({diagnostic_output:{quaternion_wxyz:[v,0,0,0]}});
 assert.notEqual(difference(row(1),row(-1)),null);
});
test('unknown/failed/null fields and unrecognized new fields cannot disappear',()=>{
 assert.notEqual(difference({pose:null},{pose:[0,0,0]}),null);
 assert.notEqual(difference({status:'failed'},{status:'supported'}),null);
 assert.notEqual(difference({},{new_health:true}),null);
});
