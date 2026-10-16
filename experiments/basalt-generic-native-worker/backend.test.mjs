// MIT. Authored NativeProfile and actual generic module; never acquired camera data.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';
import {createGenericNativeBackendFactory,ownCurrentProfile} from './backend.mjs';
import {SOFTWARE_ARTIFACT} from './software-artifact.mjs';
import {createNativeProfile} from '../native-worker-vio/profile.mjs';
import {prior,declaration} from '../native-worker-vio/fixtures.mjs';
const modulePath='/tmp/walkthu-basalt-generic-context-external/build-9f2bdb4e-cb39-4f60-92e0-2cf570ac6851/generic/reactor.wasm';
const hostPath='/tmp/walkthu-basalt-generic-context-external/source-9a714e43-0617-41c9-a930-55b4ba4bed14/host-binary.js';
const configPath='/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function profile(){const d=declaration();d.providerPolicy={allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true};const config=fs.readFileSync(configPath,'utf8');assert.equal(hash(config),'3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d');return createNativeProfile(prior(),d,config);}
function assets(){const module=new Uint8Array(fs.readFileSync(modulePath)),host=new Uint8Array(fs.readFileSync(hostPath));assert.equal(hash(module),SOFTWARE_ARTIFACT.moduleSha256);assert.equal(hash(host),SOFTWARE_ARTIFACT.hostSha256);return{module,host};}
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
for(const change of [p=>p.files['calibration.json']+=' ',p=>p.scope.clock_epoch='foreign',p=>p.scope.frame_epoch='foreign',p=>p.nativeQualified=true,p=>p.declaration.providerPolicy.allowUnmeasuredExperimentalModel=false])test('wrong model bytes/current epoch/authority rejected before artifact read',async()=>{const p=structuredClone(profile());change(p);let reads=0;const f=createGenericNativeBackendFactory({readArtifact:()=>{reads++;throw Error('must-not-read');}});await assert.rejects(f.create(p));assert.equal(reads,0);});
test('actual authored current-model UTF8 hashes and independent source scope are bound before first frame',async()=>{
 globalThis.self=globalThis;const bytes=assets(),p=profile(),f=createGenericNativeBackendFactory({readArtifact:async(_id,kind)=>bytes[kind]});const s=await f.create(p);
 try{assert.equal(s.creation.status,'created');assert.equal(s.admission.context.calibration_sha256,hash(p.files['calibration.json']));assert.equal(s.admission.context.config_sha256,hash(p.files['config.json']));assert.equal(s.admission.context.module_sha256,SOFTWARE_ARTIFACT.moduleSha256);assert.equal(s.admission.context.clock_epoch,p.sessionEpoch);assert.equal(s.admission.context.native_qualified,false);assert.equal(s.admission.context.physical_accuracy,null);assert.equal(s.admission.registration.frame_sequence_at_registration,0);assert.equal(s.call({action:'finish'}).status,'finished');}
 finally{const r=s.dispose();assert.equal(r.disposed,true);assert.equal(r.response.continuity_retirement.complete,true);assert.equal(r.response.continuity_retirement.eof_finished,true);}
 assert.throws(()=>s.call({action:'pump'}),/retired/);
});
test('caller mutation during artifact await cannot replace model bytes',async()=>{
 globalThis.self=globalThis;const bytes=assets(),g=deferred(),p=structuredClone(profile()),expected=hash(p.files['calibration.json']);let first=true;
 const f=createGenericNativeBackendFactory({readArtifact:async(_id,kind)=>{if(first){first=false;await g.promise;}return bytes[kind];}});const pending=f.create(p);p.files['calibration.json']='foreign';p.scope.clock_epoch='foreign';g.resolve();const s=await pending;
 try{assert.equal(s.admission.context.calibration_sha256,expected);assert.notEqual(s.admission.context.clock_epoch,'foreign');}finally{s.dispose();}
});
test('late artifact completion after cancellation never creates a new owner',async()=>{
 const bytes=assets(),g=deferred(),f=createGenericNativeBackendFactory({readArtifact:async(_id,kind)=>{await g.promise;return bytes[kind];}});const pending=f.create(profile());assert.equal(f.cancel(),true);g.resolve();await assert.rejects(pending,/retired|stale/);await assert.rejects(f.create(profile()),/fresh/);
});
test('asset byte mismatch cannot be admitted by a digest-shaped profile',async()=>{const b=assets();b.module=b.module.slice();b.module[0]^=1;const f=createGenericNativeBackendFactory({readArtifact:async(_id,k)=>b[k]});await assert.rejects(f.create(profile()),/module-byte-hash/);});
test('actual context override hard-retires owner rather than continuing the old stream',async()=>{globalThis.self=globalThis;const b=assets(),f=createGenericNativeBackendFactory({readArtifact:async(_id,k)=>b[k]}),s=await f.create(profile());assert.throws(()=>s.call({action:'pump',clock_epoch:'foreign'}),/override/);assert.notEqual(s.snapshot().state,'active');assert.throws(()=>s.call({action:'pump'}));assert.equal(s.dispose().disposed,true);});
test('actual raw IMU rollback poisons the owned generic backend',async()=>{globalThis.self=globalThis;const b=assets(),f=createGenericNativeBackendFactory({readArtifact:async(_id,k)=>b[k]}),s=await f.create(profile());assert.equal(s.call({action:'imu',source_ns:'1000000000',accel:[0,0,9.81],gyro:[0,0,0]}).status,'accepted-imu');assert.throws(()=>s.call({action:'imu',source_ns:'999000000',accel:[0,0,9.81],gyro:[0,0,0]}));assert.equal(s.snapshot().state,'poisoned');assert.equal(s.dispose().response,null);});
test('source profile remains explicit unmeasured prior with no automatic physical authority',()=>{const p=ownCurrentProfile(profile());assert.equal(p.cameraPrior.estimatorAdmission,false);assert.equal(p.cameraPrior.sourceQualifiedHardware,false);assert.equal(p.nativeQualified,false);assert.equal(p.metricPose,null);assert.equal(p.graphHealth,null);assert.equal(p.continuityQualified,null);});

test('static pinned host initializes without JavaScript eval capability',async()=>{const b=assets(),f=createGenericNativeBackendFactory({readArtifact:async(_id,k)=>b[k]}),original=globalThis.Function;globalThis.Function=function(){throw Error('authored-CSP-no-JS-eval');};let s;try{s=await f.create(profile());assert.equal(s.creation.status,'created');}finally{globalThis.Function=original;s?.dispose();}});
