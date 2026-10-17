import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pipelineModule from './pipeline.js';
import { createCameraGaugeController, cameraGaugePresentation, PROVISIONAL_CAMERA_MODEL, GEOMETRY_READBACK_PROFILE, PROVISIONAL_GEOMETRY_CAMERA_MODEL } from './live-gauge-controller.mjs';
import processing from './check-gauge-processing.cjs';

const I = [1,0,0,0,1,0,0,0,1];
const angle=.035, R=[Math.cos(angle),0,Math.sin(angle),0,1,0,-Math.sin(angle),0,Math.cos(angle)];
const manifest=JSON.parse(readFileSync(new URL('./live-gauge-processing.json',import.meta.url)));
function fixture(options={},readbackProfile=undefined) {
  const events=[];
  const controller=createCameraGaugeController({sessionKey:'authored-recording',onChange:e=>{events.push(e);},...options});
  const pipeline=()=>pipelineModule.createCameraObservationPipeline({gl:{},sessionKey:'authored-camera',readbackProfile,Tracker:class{reset(){}},
    localProcessingDeclaration:{protocol:'walkthu-go-declared-processing-source/v1',processingImplementationSha256:manifest.processingImplementationSha256}});
  return {controller,events,pipeline};
}
function points(rotation,t,scale=1) {
  const features=[];
  for(let row=0;row<6;row++)for(let col=0;col<10;col++) {
    const X=[(col-4.5)*.4,(row-2.5)*.45,4+((col*7+row*3)%11)*.32];
    const q=[0,1,2].map(i=>rotation.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*X[k],t[i]));
    features.push({id:row*10+col,point:[scale*(120*q[0]/q[2]+80),scale*(120*q[1]/q[2]+60)]});
  }
  assert.ok(features.every(f=>f.point[0]>=0 && f.point[0]<160*scale && f.point[1]>=0 && f.point[1]<120*scale),
    'Authored geometry must be inside the real producer image bounds');
  return features;
}
function read(p,ordinal,features=[]) {
  const s=p.localFeatureSource;
  return {protocol:'walkthu-go-local-feature-read/v1',epoch:s.epoch,readOrdinal:ordinal,imageFrameId:s.imageFrameId,
    pixelTransformId:s.pixelTransformId,width:s.width,height:s.height,state:features.length?'observed':ordinal===0?'seeded':'unknown',
    receiptClock:{id:'expo-js-performance',epoch:s.epoch,unit:'ms',semantics:'receipt-only',beforeMs:ordinal*125,
      afterMs:ordinal*125+.01,acquisitionQualified:false},captureTimestamp:null,nativeFrameId:null,features};
}
function walk(f,p) {
  const scale=p.localFeatureSource.width/160;
  f.controller.onLocalFeatures(read(p,0));
  f.controller.onLocalFeatures(read(p,1,points(I,[0,0,0],scale)));
  f.controller.onLocalFeatures(read(p,2,points(R,[.7,.04,.03],scale)));
  f.controller.onLocalFeatures(read(p,3,points(R,[.4,.04,.03],scale)));
}

test('off construction attaches no consumer or camera and discards future reads',()=>{
  const f=fixture(),p=f.pipeline();let disposed=0;p.dispose=()=>{disposed++;};
  const cleanup=f.controller.attachPipeline(p);walk(f,p);cleanup();
  assert.deepEqual(f.events,[]);assert.equal(disposed,0);
});
test('real consumer owns the actual pipeline before reads and executes internal bootstrap/PnP',()=>{
  const f=fixture(),p=f.pipeline();f.controller.setActive(true);f.controller.attachPipeline(p);walk(f,p);
  const e=f.events.at(-1);assert.equal(e.kind,'camera-gauge',JSON.stringify(f.events.map(e=>({kind:e.kind,state:e.state,reason:e.reason}))));assert.equal(e.currentSource.epoch,p.localFeatureSource.epoch);
  assert.equal(e.currentSource.readOrdinal,3);assert.equal(e.cameraGauge.effectiveReadOrdinal,3);
  assert.ok(Object.isFrozen(e.owner));assert.equal(e.canConfirmCurrent,false);assert.equal(e.anchorCount,0);
  assert.equal(e.conditionalPlan,null);assert.equal(e.calibrationQualified,false);assert.equal(e.hardwareQualified,false);
  for(const key of ['positionM','metricScale','physicalUp','physicalFloorId','walkingHeadingRad','captureClock','nativeFrameId'])assert.equal(e[key],null);
});
test('synchronous stop/background withdraws and a late source/read cannot revive the map',()=>{
  const f=fixture(),p=f.pipeline();f.controller.setActive(true);const release=f.controller.attachPipeline(p);walk(f,p);
  f.controller.setActive(false);assert.equal(f.events.at(-1).kind,'withdrawn');const length=f.events.length;
  f.controller.onLocalFeatures(read(p,4,points(R,[.3,.04,.03])));f.controller.attachPipeline(f.pipeline());release();
  assert.equal(f.events.length,length);assert.equal(f.events.at(-1).cameraGauge,null);
});
test('replacement withdraws first, delayed old reads/cleanup leave the new map alive',()=>{
  const f=fixture(),p=f.pipeline();f.controller.setActive(true);const oldCleanup=f.controller.attachPipeline(p);walk(f,p);
  const oldOwner=f.events.at(-1).owner, next=f.pipeline();f.controller.attachPipeline(next);
  assert.equal(f.events.at(-2).kind,'withdrawn');const owner=f.events.at(-1).owner;assert.notEqual(owner,oldOwner);
  const length=f.events.length;f.controller.onLocalFeatures(read(p,4));oldCleanup();assert.equal(f.events.length,length);
  walk(f,next);assert.equal(f.events.at(-1).kind,'camera-gauge');assert.equal(f.events.at(-1).owner,owner);
});
test('resume creates a new owner without carrying old pose or initial-fix authority',()=>{
  const f=fixture(),p=f.pipeline();f.controller.setActive(true);f.controller.attachPipeline(p);walk(f,p);
  const oldOwner=f.events.at(-1).owner;f.controller.setActive(false);f.controller.setActive(true);
  const next=f.pipeline();f.controller.attachPipeline(next);const e=f.events.at(-1);
  assert.equal(e.cameraGauge,null);assert.equal(e.anchorCount,0);assert.notEqual(e.owner,oldOwner);assert.equal(e.canConfirmCurrent,false);
});
test('missing calibrated camera model stays unavailable and recording producer is never disposed',()=>{
  const f=fixture({model:null}),p=f.pipeline();let disposed=0;p.dispose=()=>{disposed++;};
  f.controller.setActive(true);f.controller.attachPipeline(p);walk(f,p);
  assert.equal(f.events.at(-1).state,'unavailable');assert.equal(f.events.at(-1).cameraGauge,null);assert.equal(disposed,0);
});
test('blank/frozen reads never fabricate a gauge and dispose remains terminal',()=>{
  const f=fixture(),p=f.pipeline();f.controller.setActive(true);f.controller.attachPipeline(p);
  for(let n=0;n<8;n++)f.controller.onLocalFeatures(read(p,n));
  assert.equal(f.events.some(e=>e.cameraGauge!==null),false);f.controller.dispose();const length=f.events.length;
  f.controller.setActive(true);f.controller.attachPipeline(f.pipeline());assert.equal(f.events.length,length);
});
test('UI callback failures retire only the consumer and never escape into the recorder',()=>{
  const f=fixture({onChange:()=>{throw Error('authored UI failure');}}),p=f.pipeline();
  f.controller.setActive(true);assert.doesNotThrow(()=>f.controller.attachPipeline(p));assert.doesNotThrow(()=>walk(f,p));
  assert.doesNotThrow(()=>f.controller.dispose());
});
test('the declared source hash reverses to exact canonical processing, not native attestation',()=>{
  assert.equal(processing.checkGaugeProcessing(fileURLToPath(new URL('../../visual-features',import.meta.url))),manifest.processingImplementationSha256);
  assert.equal(createHash('sha256').update(JSON.stringify(manifest.sources)).digest('hex'),manifest.processingImplementationSha256);
  assert.equal(manifest.authority,'caller-declared-source-not-runtime-attestation');
  assert.equal(PROVISIONAL_CAMERA_MODEL.intrinsicsProvenance,'explicit-developer-intrinsics-not-measured');
  assert.equal(PROVISIONAL_CAMERA_MODEL.physicalCameraAxes,'unknown');
});

test('compact UI extracts translation from the real row-major transform and clears it on loss',()=>{
  const f=fixture(),p=f.pipeline();f.controller.setActive(true);f.controller.attachPipeline(p);walk(f,p);
  const event=f.events.at(-1),view=cameraGaugePresentation(event),matrix=event.cameraGauge.worldFromCurrentCamera;
  assert.deepEqual(view.position,[matrix[3],matrix[7],matrix[11]]);assert.equal(view.position.length,3);
  assert.equal(view.ordinal,3);f.controller.setActive(false);
  assert.equal(cameraGaugePresentation(f.events.at(-1)).position,null);
});

test('optional geometry profile declares doubled software grid/K while native calibration remains unknown',()=>{
  assert.equal(GEOMETRY_READBACK_PROFILE,'geometry320-v1');
  assert.deepEqual(PROVISIONAL_GEOMETRY_CAMERA_MODEL.K,PROVISIONAL_CAMERA_MODEL.K.map((v,i)=>i<6?v*2:v));
  assert.equal(PROVISIONAL_GEOMETRY_CAMERA_MODEL.width,320);assert.equal(PROVISIONAL_GEOMETRY_CAMERA_MODEL.height,240);
  assert.equal(PROVISIONAL_GEOMETRY_CAMERA_MODEL.intrinsicsProvenance,'explicit-developer-intrinsics-not-measured');
  assert.equal(PROVISIONAL_GEOMETRY_CAMERA_MODEL.physicalCameraAxes,'unknown');
  assert.ok(Object.isFrozen(PROVISIONAL_GEOMETRY_CAMERA_MODEL.K));
});
test('actual320 producer and declared320 model execute real same-owner geometry without rebasing provenance',()=>{
  const f=fixture({model:PROVISIONAL_GEOMETRY_CAMERA_MODEL},GEOMETRY_READBACK_PROFILE),p=f.pipeline();
  assert.equal(p.localFeatureSource.width,320);assert.equal(p.localFeatureSource.height,240);
  assert.match(p.localFeatureSource.pixelTransformId,/320x240/);
  f.controller.setActive(true);f.controller.attachPipeline(p);walk(f,p);
  const e=f.events.at(-1);assert.equal(e.kind,'camera-gauge',e.reason);
  assert.equal(e.currentSource.epoch,p.localFeatureSource.epoch);assert.equal(e.currentSource.readOrdinal,3);
  assert.equal(e.cameraGauge.effectiveReadOrdinal,3);assert.equal(e.cameraGauge.scale,'unit-baseline-gauge-not-metres');
  assert.equal(e.canConfirmCurrent,false);assert.equal(e.conditionalPlan,null);assert.equal(e.calibrationQualified,false);
  for(const key of ['positionM','metricScale','physicalUp','physicalFloorId','walkingHeadingRad','captureClock','nativeFrameId'])assert.equal(e[key],null);
});
test('same-epoch320 producer cannot silently accept a160-grid read or keep a stale displayed pose',()=>{
  const f=fixture({model:PROVISIONAL_GEOMETRY_CAMERA_MODEL},GEOMETRY_READBACK_PROFILE),p=f.pipeline();
  f.controller.setActive(true);f.controller.attachPipeline(p);walk(f,p);assert.equal(f.events.at(-1).kind,'camera-gauge');
  const mixed={...read(p,4),width:160,height:120,pixelTransformId:'normalized-texture-uv:160x120:readPixels-bottom-up-to-top-down'};
  f.controller.onLocalFeatures(mixed);assert.equal(f.events.at(-1).kind,'withdrawn');
  assert.equal(cameraGaugePresentation(f.events.at(-1)).position,null);
});
