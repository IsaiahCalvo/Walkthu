import test from 'node:test';import assert from 'node:assert/strict';
import {createSegmentedReplay} from './manager.mjs';
import {createStreamingCameraTracker} from '../ordinal-monocular-streaming-tracking/tracker.mjs';
import {STREAM_CONFIG,packet,scene} from '../ordinal-monocular-streaming-bootstrap/fixtures.mjs';
const fixture=scene(),I=[1,0,0,0,1,0,0,0,1],world=[];
for(let row=0;row<6;row++)for(let col=0;col<10;col++)world.push({id:row*10+col,X:[(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32]});
function points(i,offset=0){const R=i===0?I:fixture.R,t=i===0?[0,0,0]:[.7+(i-1)*.04,.04,.03];return world.map(({id,X})=>{
 const q=[0,1,2].map(j=>R.slice(j*3,j*3+3).reduce((v,x,k)=>v+x*X[k],t[j]));
 return {id:id+offset,point:[400*q[0]/q[2]+320,410*q[1]/q[2]+240]};});}
function first(m){const out=[];for(let i=0;i<3;i++)out.push(m.accept(packet(m.modelKey,points(i),i+1)));return out;}
test('actual two-view/PnP/loss is exact canonical through first loss, then a genuinely new map can track',()=>{
 for(const profile of ['adjacent','windowed']){
  const m=createSegmentedReplay(STREAM_CONFIG,profile),baseline=createStreamingCameraTracker(STREAM_CONFIG);
  for(let i=0;i<4;i++){
   const f=packet(m.modelKey,i===3?[]:points(i),i+1),r=m.accept(f),b=baseline.accept(f);
   assert.deepEqual(r.originalInput,r.boundInput);
   if(profile==='adjacent')assert.deepEqual(r.trackerOutput,b);
   else{assert.equal(r.trackerOutput.phase,b.phase);assert.deepEqual(r.trackerOutput.pose,b.pose);}
   if(i===2)assert.ok(r.cameraPose);if(i===3){assert.equal(r.state,'lost');assert.equal(r.cameraPose,null);assert.equal(r.pendingReset,true);}
  }
  for(let i=4;i<7;i++){
   const raw=packet(m.modelKey,points(i-4,1000),i+1),r=m.accept(raw);
   assert.equal(r.segment.generation,1);assert.equal(r.segment.previousLossOriginalReadOrdinal,3);
   assert.equal(r.boundInput.readOrdinal,i);assert.equal(r.boundInput.epoch,raw.epoch);assert.deepEqual(r.boundInput.receipt,raw.receipt);
   assert.equal(r.boundInput.imageFrameId,raw.imageFrameId);assert.deepEqual(r.boundInput.features,raw.features);
   assert.equal(r.originalInput.requestSequence,i+1);assert.equal(r.boundInput.requestSequence,i-3);
   assert.equal(r.boundInput.skippedReadAttempts,i===4?4:0);
   assert.equal(r.segment.registrationToPrevious,'unknown');assert.equal(r.segment.buildingRegistration,'unknown');
   if(i===4)assert.equal(r.state,'waiting');if(i===5)assert.equal(r.state,'provisional-seed');
   if(i===6){assert.equal(r.state,'tracking');assert.ok(r.cameraPose);assert.notEqual(r.cameraPose.gaugeId,STREAM_CONFIG.ownerEpoch+':unregistered-camera-gauge');}
  }
 }
});
test('failed current old map is consumed once and never retried in a new owner',()=>{
 const m=createSegmentedReplay(STREAM_CONFIG);first(m);const lost=m.accept(packet(m.modelKey,[],4));
 assert.equal(lost.sourceReads,4);assert.equal(lost.segments,1);assert.equal(lost.trackerOutput.actualPnPCalls,2);
 const repeated=m.accept(packet(m.modelKey,[],4));assert.equal(repeated.state,'failed');assert.equal(repeated.segments,1);assert.equal(repeated.pendingReset,false);
});
test('source lineage survives map loss and rejects feature resurrection instead of restarting',()=>{
 const m=createSegmentedReplay(STREAM_CONFIG);first(m);m.accept(packet(m.modelKey,[],4));
 const r=m.accept(packet(m.modelKey,points(0),5));assert.equal(r.state,'failed');assert.equal(r.segments,1);assert.match(r.reason,/lineage/);
});
test('foreign source, processing, model and receipt rollback after loss are fatal',()=>{
 for(const mode of ['epoch','ownerEpoch','processingImplementationSha256','modelKey','pixelTransformId','clock']){
  const m=createSegmentedReplay(STREAM_CONFIG);first(m);m.accept(packet(m.modelKey,[],4));
  const f=packet(m.modelKey,points(0,1000),5);if(mode==='clock')f.receipt.beforeMs=0;else f[mode]='foreign';
  const r=m.accept(f);assert.equal(r.state,'failed',mode);assert.equal(r.segments,1);assert.equal(r.cameraPose,null);assert.equal(r.pendingReset,false);
 }
});
test('waiting does not reset, frozen/empty source yields no pose, and explicit close never resumes',()=>{
 const m=createSegmentedReplay(STREAM_CONFIG);for(let i=0;i<5;i++){const r=m.accept(packet(m.modelKey,[],i+1));assert.equal(r.state,'waiting');assert.equal(r.segments,1);assert.equal(r.cameraPose,null);}
 m.close();assert.equal(m.accept(packet(m.modelKey,points(0),6)).state,'retired');assert.equal(m.snapshot().segments,1);
});
test('absolute read ordinal and capture unknowns survive a nonzero first source read',()=>{
 const m=createSegmentedReplay(STREAM_CONFIG),f=packet(m.modelKey,points(0),1,100),r=m.accept(f);
 assert.equal(r.boundInput.readOrdinal,100);assert.equal(r.boundInput.skippedReadAttempts,100);
 for(const k of ['captureClock','rawCaptureTimestampNs','nativeFrameId','sourceCameraOrdinal'])assert.equal(r.boundInput[k],null);
 assert.equal(r.segment.sourceEpoch,STREAM_CONFIG.epoch);assert.equal(r.segment.startOriginalReadOrdinal,100);
 assert.equal(r.positionM,null);assert.equal(r.physicalUp,null);assert.equal(r.walkingHeadingRad,null);assert.equal(r.floor,null);
});
test('constructor ownership is held against later caller mutation and caller pose/seed inputs are rejected',()=>{
 const options=structuredClone(STREAM_CONFIG),m=createSegmentedReplay(options);options.ownerEpoch='foreign';options.model.K[0]=1;
 assert.equal(m.accept(packet(m.modelKey,points(0),1)).state,'waiting');
 assert.throws(()=>createSegmentedReplay({...STREAM_CONFIG,seedPose:{}}));assert.throws(()=>createSegmentedReplay(STREAM_CONFIG,'best-offset'));
});
