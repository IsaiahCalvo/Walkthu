import {imuLossEvidenceForViewer} from './imu-loss-admission.mjs';
// Mechanically reused authored native controls; generic software identity only.
// SPDX-License-Identifier: MIT
// Actual source/profile/interpolation code with explicit authored Worker ABI seams;
// no mocked estimator is supplied by production defaults or counted as numerical proof.
import {authoredSoftwareContext} from './software-context-fixture.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import {createOriginalFlowNativeController} from './controller.mjs';
import {createOriginalFlowInputAdapter} from './input.mjs';
import {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';
import {createNativeProfile} from '../native-worker-vio/profile.mjs';
import {createImuSynchronizer} from './imu.mjs';
import {prior,declaration,frame,initial,batch,sample,stamp} from '../native-worker-vio/fixtures.mjs';
const deferred=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return{promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};
function setup({createGate,processGate,disposeGate,count=42,maxFeatureCount=80,mutate}={}){
 let profile=createNativeProfile(prior(),declaration(),'{}'),now=0,calls=0,disposals=0,creates=0;
 const actualImu=createImuSynchronizer(profile),seen=[],candidates=[],states=[];
 const port={softwareContext:authoredSoftwareContext(profile),async process(packet){calls++;seen.push(packet);if(processGate)await processGate.promise;if(packet.sequence===0)actualImu.importStartupWitness(packet.imuStartupWitness??null);for(const b of packet.rawImuBatches)actualImu.ingest(b);const p=actualImu.prepare(packet.frame.sourceClock.value),consumed=p.grid.at(-1).sourceNs;
  const result={sequence:packet.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:'observed',observations:count,frontendProcessed:true},backend:{imuLossAdmission:imuLossEvidenceForViewer(actualImu.imuLossAdmission(),profile),genericSoftwareContext:port.softwareContext,actualConsumedNs:consumed,...actualImu.commit(consumed),conditionalEligible:false,conditionalCandidate:null,graphHealth:null,continuityQualified:null}};mutate?.(result);return result;},
  async dispose(){disposals++;if(disposeGate)return disposeGate.promise;return{disposed:true};}};
 actualImu.bindRuntimeOwner(port.softwareContext);
 const factory={protocol:PROTOCOL,authority:AUTHORITY,artifacts:ARTIFACTS,async create(p){creates++;assert.deepEqual(p.files,profile.files);if(createGate)await createGate.promise;return port;}};
 const controller=createOriginalFlowNativeController({factory,deriveProfile:()=>profile,maxFeatureCount,nowMs:()=>now,onState:s=>states.push(s),onCandidate:(c,s)=>candidates.push({c,s})});
 const at=ms=>{const f=structuredClone(frame(profile));f.token='authored-frame-'+ms;f.sourceClock.value=stamp(ms);f.receiptClock.value=stamp(ms+1);f.metadataQualification.scope.sourceClock.value=stamp(ms);return f;};
 return{controller,port,factory,at,seen,states,candidates,get profile(){return profile;},changeProfile:p=>{profile=p;},setNow:n=>{now=n;},get calls(){return calls;},get creates(){return creates;},get disposals(){return disposals;},async ready(){await controller.processFrame(at(0));await flush();assert.equal(controller.snapshot().phase,'ready');}};
}
test('factory must explicitly bind native authority,generic321a artifacts and rolling policy',()=>{
 for(const change of [{protocol:'public'},{authority:'provided-TUMVI-room1-calibration-no-phone-authority'},{artifacts:{...ARTIFACTS,numericalParity:'passed'}}]){
  const s=setup();assert.throws(()=>createOriginalFlowNativeController({factory:{...s.factory,...change},deriveProfile:()=>s.profile}),/versioned/);
 }
});
test('unknown model cannot initialize a Worker or substitute source calibration',async()=>{
 const s=setup();const c=createOriginalFlowNativeController({factory:s.factory,deriveProfile:()=>{throw Error('unknown-K');}});
 assert.equal((await c.processFrame(s.at(0))).state,'unknown');assert.equal(s.creates,0);assert.equal(c.snapshot().phase,'waiting-model');await c.close();
});
test('owned-arrival admission reconstructs current model without creating an engine or advancing selected clocks',async()=>{
 const s=setup(),before=s.controller.snapshot(),key=s.controller.admitOwnedCameraFrame(s.at(20));
 assert.equal(typeof key,'string');assert.equal(s.controller.admitOwnedCameraFrame(s.at(30)),key);
 assert.deepEqual(s.controller.snapshot(),before);assert.equal(s.creates,0);assert.equal(s.calls,0);
 // If arrival inspection had advanced selected clocks, this earlier first actual
 // selected frame would incorrectly look like a replay.
 await s.controller.processFrame(s.at(10));await flush();assert.equal(s.controller.snapshot().phase,'ready');await s.controller.close();
});
test('unknown-model arrival admission is explicit null and preserves startup unknown without borrowed calibration',async()=>{
 const s=setup(),c=createOriginalFlowNativeController({factory:s.factory,deriveProfile:()=>{throw Error('unknown-current-model');}}),before=c.snapshot();
 assert.equal(c.admitOwnedCameraFrame(s.at(0)),null);assert.deepEqual(c.snapshot(),before);assert.equal(s.creates,0);await c.close();
});
test('every pending arrival checks full model bytes even without a changed restart key',async()=>{
 for(const kind of ['config','camera-K']){
  const s=setup();await s.ready();const original=s.profile,p=prior();if(kind==='camera-K')p.calibration.camera.intrinsics.fx+=1;
  const changed=createNativeProfile(p,declaration(),kind==='config'?'{"changed_config":true}':'{}');
  assert.equal(changed.cameraRestartKey,original.cameraRestartKey);s.changeProfile(changed);
  assert.throws(()=>s.controller.admitOwnedCameraFrame(s.at(10)),/profile-change/);assert.equal(s.controller.snapshot().phase,'retiring');assert.equal(s.candidates.at(-1).c,null);
  await s.controller.close();assert.equal(s.calls,0);assert.equal(s.creates,1);
 }
});
test('owned-arrival admission validates current image scope/clock/raster metadata without submitting a frame',async()=>{
 for(const mutate of [f=>f.metadataQualification.scope.opticalEpoch='foreign',f=>f.sourceClock.timestampSource='unknown',f=>f.outputWidth=80]){
  const s=setup();await s.ready();const incoming=s.at(10);mutate(incoming);assert.throws(()=>s.controller.admitOwnedCameraFrame(incoming));
  assert.equal(s.calls,0);assert.equal(s.candidates.at(-1).c,null);await s.controller.close();
 }
});
for(const change of [f=>f.sourceClock.timestampSource='unknown',f=>f.sourceClock.value=Number(f.sourceClock.value),f=>f.metadataQualification.raw=null,f=>f.metadataQualification.scope.opticalEpoch='foreign'])test('unknown/raw malformed capture provenance stays unadmitted',async()=>{const s=setup();const f=s.at(0);change(f);assert.equal((await s.controller.processFrame(f)).state,'unknown');assert.equal(s.creates,0);await s.controller.close();});
test('actual startup source remains explicitly unadmitted without hidden raw buffering',async()=>{
 const g=deferred(),s=setup({createGate:g});await s.controller.processFrame(s.at(0));s.controller.processImu(initial());await s.controller.processFrame(s.at(1));
 assert.equal(s.controller.snapshot().startupImuRecordsUnknown,7);assert.equal(s.calls,0);g.resolve();await flush();await s.controller.close();
});
test('completed frame retains exact above-binary64 ns and independent consumed dependency evidence',async()=>{
 const s=setup();await s.ready();s.controller.processImu(initial());assert.deepEqual(await s.controller.processFrame(s.at(10)),{state:'observed',featureCount:42,reason:'actual-original-flow-completed-unqualified'});
 assert.equal(s.seen[0].frame.sourceClock.value,stamp(10));const source=s.candidates.at(-1).s;
 assert.equal(source.rawCameraSourceClock.value,stamp(10));assert.equal(source.actualBackendConsumedNs,stamp(12));assert.equal(source.sourceToHostMapping,null);assert.equal(source.nativeQualified,false);assert.equal(source.contributingNativeSources[0].registrationEvidence,'api-reported-not-physical-attestation');await s.controller.close();
});
test('full512 count is not truncated or presented as a known zero in legacy UI',async()=>{
 const s=setup({count:512});await s.ready();s.controller.processImu(initial());assert.deepEqual(await s.controller.processFrame(s.at(10)),{state:'unknown',featureCount:0,reason:'original-flow-count-in-versioned-diagnostics'});assert.equal(s.controller.snapshot().observations,512);await s.controller.close();
});
for(const change of [b=>b.samples[1].registrationId.value='other',b=>b.samples[1].registrationEpoch.value='other',b=>b.samples[1].coordinateFrame='phone-yaw',b=>b.samples[1].unit='deg/s',b=>b.nativeDiagnostics.droppedSamples.value='1',b=>b.samples[1].timestampNs=1,b=>b.samples[1].values=[0,NaN,0]])test('mixed registration/unit/clock/loss malformed IMU fails before owned-buffer ACK eligibility',async()=>{const s=setup();await s.ready();const b=initial();change(b);assert.throws(()=>s.controller.processImu(b));assert.equal(s.calls,0);await s.controller.close();});
for(const offset of [-1,0])test('camera rollback/replay/gap retires a current source without auto-restart',async()=>{const s=setup();await s.ready();await assert.rejects(s.controller.processFrame(s.at(offset)));await s.controller.close();assert.equal(s.creates,1);await assert.rejects(s.controller.processFrame(s.at(10)),/fresh/);});
test('receipt rollback retires even when source timestamp advances',async()=>{const s=setup();await s.ready();const f=s.at(10);f.receiptClock.value=stamp(0);await assert.rejects(s.controller.processFrame(f));await s.controller.close();});
test('changed declared profile/world retires rather than borrowing calibration or old fixes',async()=>{const s=setup();await s.ready();const d=declaration();d.worldEpoch='new-world';s.changeProfile(createNativeProfile(prior(),d,'{}'));await assert.rejects(s.controller.processFrame(s.at(10)));await s.controller.close();assert.equal(s.creates,1);});
test('IMU source20ms gap stays strict',async()=>{const s=setup();await s.ready();s.controller.processImu(batch([sample('accelerometer',0,1),sample('gyroscope',2,2)]));assert.throws(()=>s.controller.processImu(batch([sample('accelerometer',21,3)])));await s.controller.close();});
test('actual consumed watermark mismatch retires instead of claiming backend consumption',async()=>{const s=setup({mutate:r=>r.backend.backendConsumedGridTimes=[]});await s.ready();s.controller.processImu(initial());await assert.rejects(s.controller.processFrame(s.at(10)),/consumption/);await s.controller.close();assert.equal(s.controller.snapshot().completedFrames,0);});
test('reset immediately withdraws candidate but awaits actual in-flight work AND dispose',async()=>{
 const g=deferred(),d=deferred(),s=setup({processGate:g,disposeGate:d});await s.ready();s.controller.processImu(initial());const frame=s.controller.processFrame(s.at(10));await flush();const close=s.controller.reset();let done=false;close.then(()=>{done=true;});await flush();assert.equal(done,false);assert.equal(s.disposals,0);assert.equal(s.candidates.at(-1).c,null);g.resolve();await assert.rejects(frame);await flush();assert.equal(s.disposals,1);assert.equal(done,false);d.resolve({disposed:true});await close;assert.equal(s.controller.snapshot().phase,'retired');assert.equal(s.controller.snapshot().completedFrames,0);
});
test('false dispose ACK remains failed/unknown instead of releasing a runtime',async()=>{const d=deferred(),s=setup({disposeGate:d});await s.ready();const close=s.controller.close();d.resolve({disposed:false});await assert.rejects(close,/unconfirmed/);assert.equal(s.controller.snapshot().phase,'failed');});
test('late initialization cannot revive a cancelled source and is actually disposed',async()=>{const g=deferred(),s=setup({createGate:g});await s.controller.processFrame(s.at(0));const close=s.controller.close();g.resolve();await close;assert.equal(s.controller.snapshot().phase,'retired');assert.equal(s.disposals,1);assert.equal(s.states.filter(x=>x.phase==='ready').length,0);});
test('one outstanding frame cannot be bypassed by a second frame',async()=>{const g=deferred(),s=setup({processGate:g});await s.ready();s.controller.processImu(initial());const first=s.controller.processFrame(s.at(10));await flush();await assert.rejects(s.controller.processFrame(s.at(11)),/one-frame/);g.resolve();await assert.rejects(first);await s.controller.close();assert.equal(s.calls,1);});
test('zero or arbitrarily large IMU batches fail rather than queue unbounded work',async()=>{for(const n of [0,33]){const s=setup();await s.ready();assert.throws(()=>s.controller.processImu(batch(Array.from({length:n},()=>sample('gyroscope',2,1)))));await s.controller.close();}});
test('bounded source adapter takes owned copies without freezing caller samples',()=>{const s=setup();const a=createOriginalFlowInputAdapter({profile:s.profile,deriveProfile:()=>s.profile}),b=initial();a.acceptImu(b);b.samples[0].values[0]=999;assert.equal(Object.isFrozen(b),false);const p=a.prepareFrame(s.at(10));assert.notEqual(p.rawImuBatches[0].samples[0].values[0],999);a.close();});
test('first-later wait is rejected at100ms even before its real timer fires',async()=>{const s=setup();await s.ready();s.controller.processImu(batch([sample('accelerometer',0,1),sample('gyroscope',2,2)]));const work=s.controller.processFrame(s.at(10));s.setNow(100);s.controller.processImu(batch([sample('accelerometer',5,3),sample('gyroscope',7,4),sample('accelerometer',10,5),sample('gyroscope',12,6),sample('accelerometer',15,7)]));await assert.rejects(work);assert.equal(s.calls,0);await s.controller.close();});
test('fulfilled Worker results at900ms remain late rather than qualifying after event-loop stall',async()=>{const g=deferred(),s=setup({processGate:g});await s.ready();s.controller.processImu(initial());const work=s.controller.processFrame(s.at(10));await flush();s.setNow(900);g.resolve();await assert.rejects(work,/late-worker/);await s.controller.close();assert.equal(s.controller.snapshot().completedFrames,0);});
test('native receipt rollback is rejected independently of increasing sample acquisition ns',async()=>{const s=setup();await s.ready();const b=initial();b.samples[1].receiptElapsedRealtimeNs=stamp(100);assert.throws(()=>s.controller.processImu(b),/receipt-rollback/);await s.controller.close();});

test('explicit512 native processing returns the full actual count through the declared contract',async()=>{const s=setup({count:512,maxFeatureCount:512});await s.ready();s.controller.processImu(initial());assert.deepEqual(await s.controller.processFrame(s.at(10)),{state:'observed',featureCount:512,reason:'actual-original-flow-completed-unqualified'});await s.controller.close();});

test('a gap while real factory initialization is pending is unadmitted startup rather than backend history',async()=>{const gate=deferred(),s=setup({createGate:gate});await s.controller.processFrame(s.at(0));assert.equal((await s.controller.processFrame(s.at(5000))).state,'unknown');assert.equal(s.controller.snapshot().phase,'initializing');assert.equal(s.calls,0);gate.resolve();await flush();assert.equal(s.controller.snapshot().phase,'ready');await s.controller.close();});
test('startup rollback is still fatal before backend admission',async()=>{const gate=deferred(),s=setup({createGate:gate});await s.controller.processFrame(s.at(10));await assert.rejects(s.controller.processFrame(s.at(9)));gate.resolve();await s.controller.close();assert.equal(s.calls,0);});
test('startup owner or clock epoch changes cannot borrow the pending factory',async()=>{for(const kind of ['owner','clock']){const gate=deferred(),s=setup({createGate:gate});await s.controller.processFrame(s.at(0));const f=s.at(1);if(kind==='owner'){const d=declaration();d.worldEpoch='foreign-world';s.changeProfile(createNativeProfile(prior(),d,'{}'));}else f.sourceClock.epoch='foreign-epoch';await assert.rejects(s.controller.processFrame(f));gate.resolve();await s.controller.close();assert.equal(s.calls,0);}});
test('after the first actual backend call a251ms camera gap still retires without a second call',async()=>{const s=setup();await s.ready();s.controller.processImu(initial());await s.controller.processFrame(s.at(10));assert.equal(s.calls,1);await assert.rejects(s.controller.processFrame(s.at(261)));await s.controller.close();assert.equal(s.calls,1);});
test('malformed fulfilled init context retires and disposes the actual returned Worker port',async()=>{const s=setup();s.port.softwareContext.creationContext.clock_epoch='foreign';await s.controller.processFrame(s.at(0));await flush();await s.controller.close();assert.equal(s.controller.snapshot().phase,'failed');assert.equal(s.disposals,1);assert.equal(s.calls,0);});
test('response context replacement fails before consumption or completed-frame publication',async()=>{const s=setup({mutate:r=>{r.backend.genericSoftwareContext=structuredClone(r.backend.genericSoftwareContext);r.backend.genericSoftwareContext.creationContext.owner_binding='foreign';}});await s.ready();s.controller.processImu(initial());await assert.rejects(s.controller.processFrame(s.at(10)),/owner-changed/);await s.controller.close();assert.equal(s.controller.snapshot().completedFrames,0);});

// Actual live failure counters, authored clocks/rows: startup is explicitly unadmitted.
test('latest explicit unadmitted startup counters62/36 admit one exact first retained window',async()=>{
 const gate=deferred(),s=setup({createGate:gate});await s.controller.processFrame(s.at(0));
 const history=initial();history.nativeDiagnostics.droppedSamples.value='62';history.nativeDiagnostics.droppedBatchesForUnacknowledgedImu.value='36';s.controller.processImu(history);
 gate.resolve();await flush();const retained=initial();for(const row of retained.samples){row.timestampNs=(BigInt(row.timestampNs)+20000000n).toString();row.receiptElapsedRealtimeNs=(BigInt(row.receiptElapsedRealtimeNs)+20000000n).toString();row.observationOrdinal.value+=8;}
 retained.nativeDiagnostics=structuredClone(history.nativeDiagnostics);
 assert.doesNotThrow(()=>s.controller.processImu(retained));await s.controller.processFrame(s.at(30));assert.equal(s.calls,1);assert.equal(s.controller.snapshot().completedFrames,1);await s.controller.close();
});

test('Worker baseline mismatch withdraws before any consumption publication',async()=>{const s=setup({mutate:r=>{r.backend.imuLossAdmission=structuredClone(r.backend.imuLossAdmission);r.backend.imuLossAdmission.rawCounterBaseline.droppedSamples='1';}});await s.ready();s.controller.processImu(initial());await assert.rejects(s.controller.processFrame(s.at(10)),/admission-mismatch/);assert.equal(s.controller.snapshot().completedFrames,0);assert.equal(s.candidates.at(-1).c,null);await s.controller.close();});

test('actual consumed provenance retains current native reported transport properties beyond the parser',async()=>{
 const s=setup();await s.ready();const b=initial();b.nativeDiagnostics.imuTransportPolicy={state:'reported',value:'retain-pending-32/v1',reason:'native-reported'};b.nativeDiagnostics.pendingImuCapacity={state:'reported',value:32,reason:'native-reported'};
 s.controller.processImu(b);await s.controller.processFrame(s.at(10));const source=s.candidates.at(-1).s,transport=source.contributingNativeTransportReports;
 assert.equal(transport.authority,'native-reported-software-transport-not-acquisition-proof');assert.equal(transport.groups[0].imuTransportPolicy.value,'retain-pending-32/v1');assert.equal(transport.groups[0].pendingImuCapacity.value,32);assert.deepEqual(transport.groups[0].observationOrdinals,source.contributingNativeSources.map(r=>r.observationOrdinal));assert.equal(source.nativeQualified,false);await s.controller.close();
});
for(const change of [backend=>{delete backend.contributingNativeTransportReports;},backend=>{backend.contributingNativeTransportReports=structuredClone(backend.contributingNativeTransportReports);backend.contributingNativeTransportReports.groups[0].pendingImuCapacity={state:'reported',value:32,reason:'native-reported'};}])test('independent Worker consumed transport mismatch withdraws before any completed frame publication',async()=>{
 const s=setup({mutate:r=>change(r.backend)});await s.ready();s.controller.processImu(initial());await assert.rejects(s.controller.processFrame(s.at(10)),/consumption-mismatch/);assert.equal(s.controller.snapshot().completedFrames,0);assert.deepEqual(s.candidates.at(-1),{c:null,s:null});await s.controller.close();assert.equal(s.disposals,1);
});
