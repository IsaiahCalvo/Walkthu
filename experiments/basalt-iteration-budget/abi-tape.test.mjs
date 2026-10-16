// Original MIT. Authored call-boundary/ownership controls, no sensor data or WASM.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { openAbiTape } from './abi-tape.mjs';
const header = { moduleSha256: 'a'.repeat(64), hostSha256: 'b'.repeat(64), files: { 'calibration.json': '{"exact":1}\n', 'config.json': ' {"value0":{"config.vio_max_iterations":7}}\n' } };
function fixture(fn) { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'authored-abi-tape-')); try { fn(path.join(root,'tape.jsonl')); } finally { fs.rmSync(root,{recursive:true}); } }
test('verbatim file strings and complete ordered call snapshots precede invocation', () => fixture(file => {
 const tape = openAbiTape(file,header); const packet = { action:'camera',handle:3,source_ns:'1500000000000000001',source_valid:false,source_clock:'raw',clock_epoch:'epoch',frame_epoch:'world',capture_id:'capture-0',observations:[[[0,2,3]]] };
 tape.beforeCall({action:'create',mode:'mono',qualification:'unqualified-source',source_clock:'raw',clock_epoch:'epoch',frame_epoch:'world'});
 tape.beforeCall(packet); packet.source_valid=true; packet.observations[0][0][1]=99;
 const before = fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
 assert.equal(before.length,3); assert.deepEqual(before[0].files,header.files); assert.equal(before[2].input.source_valid,false); assert.equal(before[2].input.observations[0][0][1],2); assert.equal(before[2].input.source_ns,'1500000000000000001'); assert.equal(before[2].ordinal,1);
 const result=tape.close({status:'failed'}),bytes=fs.readFileSync(file);
 assert.equal(result.callCount,2); assert.equal(result.bytes,bytes.length); assert.equal(result.sha256,crypto.createHash('sha256').update(bytes).digest('hex'));
 assert.equal(JSON.parse(bytes.toString().trim().split('\n').at(-1)).status,'failed');
}));
test('failed persistence/invalid input cannot invoke estimator and incomplete tape is not complete', () => fixture(file => {
 const tape=openAbiTape(file,header,1024); let calls=0;
 const invoke=packet=>{tape.beforeCall(packet);calls++;};
 for(const packet of [{action:'imu',source_ns:1n},{action:'imu',accel:[NaN,0,0]},{action:'imu',missing:undefined},{action:'camera',oversize:'x'.repeat(2048)}]) assert.throws(()=>invoke(packet));
 assert.equal(calls,0); const lines=fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse); assert.equal(lines.length,1); assert.equal(lines[0].kind,'header');
 const end=tape.close({status:'failed'}); assert.equal(end.callCount,0); assert.throws(()=>tape.beforeCall({action:'finish'}));
}));
test('untracked disposal is explicitly separate and duplicate tape files fail closed', () => fixture(file => {
 const tape=openAbiTape(file,header); tape.beforeCall({action:'finish',handle:0});
 tape.close({status:'completed-offline-source-comparison',hostRetirement:{afterState:'disposed'}});
 const lines=fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
 assert.equal(lines.at(-1).internalHostDisposeIsNotWrapperCall,true); assert.deepEqual(lines.filter(v=>v.kind==='call').map(v=>v.input.action),['finish']); assert.throws(()=>openAbiTape(file,header)); assert.throws(()=>tape.close({status:'failed'}));
}));
