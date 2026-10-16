// SPDX-License-Identifier: MIT
import test from'node:test';import assert from'node:assert/strict';
import{PROGRESS,progressRecord}from'./telemetry.mjs';
import{createOriginalFlowBridgeBinding}from'./bridge-factory.mjs';
test('progress retains own-realm clocks and strips unapproved payload rather than source values',()=>{const input={protocol:PROGRESS,rpc:1,ordinal:0,stage:'worker-process-begin',realm:'original-flow-native-worker',monotonicMs:10,timeOrigin:123,source_ns:'never-forwarded',pixels:[1]};const r=progressRecord(input);assert.equal(r.timeOrigin,123);assert.equal('source_ns'in r,false);assert.equal('pixels'in r,false);});
test('malformed progress cannot make nonfinite/unknown realms into trusted timing',()=>{const base={protocol:PROGRESS,rpc:1,ordinal:0,stage:'worker-process-begin',realm:'original-flow-native-worker',monotonicMs:10,timeOrigin:123};for(const patch of[{ordinal:32},{monotonicMs:NaN},{rpc:0},{stage:'raw data'},{realm:'phone-source-clock'}])assert.throws(()=>progressRecord({...base,...patch}));});
test('foreign progress fails closed without completing a current transport promise',async()=>{const b=createOriginalFlowBridgeBinding({context:'current'}),p=b.attach(()=>{});b.receive(JSON.stringify({kind:PROGRESS,context:'foreign',id:0,progress:{}}));await assert.rejects(p,/progress-context/);assert.equal(b.snapshot().closed,true);});
