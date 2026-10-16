// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {difference,parseAbiTape,requireNumericalExercise} from './compare.mjs';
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
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
function fixture() {
 const files={'calibration.json':'{"model":"authored-unknown"}\n','config.json':'{"value0":{"config.vio_max_iterations":7}}\n'};
 const expected={moduleSha256:'a'.repeat(64),hostSha256:'b'.repeat(64),files,expectedCommands:5,expectedCameras:1};
 const scope={source_clock:'authored-source-ns',clock_epoch:'source-1',frame_epoch:'world-1'};
 const inputs=[{...scope,action:'create',mode:'mono',qualification:'authored-simulation-only'},
  {...scope,action:'imu',handle:1,source_ns:'9007199254740993',accel:[0,0,9.81],gyro:[0,0,0]},
  {...scope,action:'camera',handle:1,source_ns:'9007199254740994',capture_id:'capture-1',observations:[[]],source_valid:false},
  {...scope,action:'pump',handle:1},{...scope,action:'finish',handle:1}];
 const rows=[{kind:'header',format:'walkthu-basalt-abi-tape-v1',moduleSha256:expected.moduleSha256,hostSha256:expected.hostSha256,files:{...files},fileSha256:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,hash(v)]))},
  ...inputs.map((input,ordinal)=>({kind:'call',ordinal,input})),
  {kind:'footer',status:'completed-offline-source-comparison',callCount:inputs.length,hostRetirement:{disposed:true},internalHostDisposeIsNotWrapperCall:true,completeness:'wrapper-issued calls only; a terminal footer is required'}];
 return {expected,rows,encode:()=>rows.map(row=>JSON.stringify(row)).join('\n')+'\n'};
}
test('exact pre-call tape retains beyond-safe-integer ns and explicit false validity',()=>{
 const f=fixture(),parsed=parseAbiTape(f.encode(),f.expected);
 assert.equal(parsed.commands[1].source_ns,'9007199254740993');
 assert.equal(parsed.commands[2].source_valid,false);
 assert.equal(parsed.commands.length,5); // Internal host disposal is not synthesized as a sixth call.
});
test('WASI file strings must match exact supplied bytes, including whitespace',()=>{
 const f=fixture();f.rows[0].files['config.json']=f.rows[0].files['config.json'].trim();
 f.rows[0].fileSha256['config.json']=hash(f.rows[0].files['config.json']);
 assert.throws(()=>parseAbiTape(f.encode(),f.expected),/tape-file-bytes/);
});
test('file hash cannot attest different bytes',()=>{
 const f=fixture();f.rows[0].fileSha256['calibration.json']='f'.repeat(64);
 assert.throws(()=>parseAbiTape(f.encode(),f.expected),/tape-file-bytes/);
});
test('module and host identities bind tape to actual original execution',()=>{
 for(const key of ['moduleSha256','hostSha256']){const f=fixture();f.rows[0][key]='c'.repeat(64);assert.throws(()=>parseAbiTape(f.encode(),f.expected),/tape-origin-identity/);}
});
test('camera validity is required, with no reconstruction from observations',()=>{
 const f=fixture();delete f.rows[3].input.source_valid;
 assert.throws(()=>parseAbiTape(f.encode(),f.expected),/explicit-source-valid-required/);
});
test('ordinal gap, duplicate, negative and string ordinal fail before replay',()=>{
 for(const value of [3,0,-1,'1']){const f=fixture();f.rows[2].ordinal=value;assert.throws(()=>parseAbiTape(f.encode(),f.expected),/tape-call-order/);}
});
test('truth/expected outputs cannot be supplied to numerical component',()=>{
 for(const key of ['truth','position','expectedPose']){const f=fixture();f.rows[3].input[key]=[0,0,0];assert.throws(()=>parseAbiTape(f.encode(),f.expected),/unknown-ABI-input-no-truth/);}
});
test('wrong epoch, scope or reused handle is rejected',()=>{
 for(const [key,value] of [['frame_epoch','world-2'],['clock_epoch','source-2'],['source_clock','receipt-clock'],['handle',2]]){const f=fixture();f.rows[3].input[key]=value;assert.throws(()=>parseAbiTape(f.encode(),f.expected),/tape-(scope|handle)-change/);}
});
test('truncation and missing footer cannot qualify a partial tape',()=>{
 const f=fixture();assert.throws(()=>parseAbiTape(f.encode().slice(0,-1),f.expected),/bounded-complete-tape/);
 f.rows.pop();assert.throws(()=>parseAbiTape(f.encode(),f.expected),/tape-footer/);
});
test('call/camera denominator mismatch fails',()=>{
 const f=fixture();assert.throws(()=>parseAbiTape(f.encode(),{...f.expected,expectedCommands:6}),/command-denominator/);
 assert.throws(()=>parseAbiTape(f.encode(),{...f.expected,expectedCameras:2}),/camera-denominator/);
});
test('failed terminal source attempt is preserved as failed, not rewritten as completed',()=>{
 const f=fixture();f.rows.at(-1).status='failed';assert.equal(parseAbiTape(f.encode(),f.expected).footer.status,'failed');
});
test('create must be first and scope is never inferred from later calls',()=>{
 const f=fixture();f.rows[1].input={...f.rows[2].input};assert.throws(()=>parseAbiTape(f.encode(),f.expected),/tape-first-create/);
});
test('receipt substitution and rounded numeric ns cannot replace exact source strings',()=>{
 const f=fixture();f.rows[2].input.source_ns=9007199254740992;assert.throws(()=>parseAbiTape(f.encode(),f.expected),/explicit-source-ns/);
});
test('paired gate requires real emitted output and optimizer attempts in BOTH modules',()=>{
 assert.doesNotThrow(()=>requireNumericalExercise(1,[1,1]));
 for(const [emitted,counts]of [[0,[1,1]],[1,[0,1]],[1,[1,0]],[1,[]],[1,[null,1]]])assert.throws(()=>requireNumericalExercise(emitted,counts),/numerical-estimator-not-exercised/);
});
