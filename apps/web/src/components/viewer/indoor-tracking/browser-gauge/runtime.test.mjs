// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createBrowserGaugeRuntime, BROWSER_GAUGE_PROTOCOL } from './runtime.mjs';
import { BROWSER_GAUGE_LICENSE_NOTICES, installBrowserGaugeLicenseNotices } from './license-notices.mjs';
import { BROWSER_KERNEL_SHA256 } from './processing-id.mjs';
const owner = Object.freeze({ ownerId:'authored',walkthroughId:'walk',sessionId:'s',ownerEpoch:'owner-1' });
const source = Object.freeze({protocol:'walkthu-browser-camera-source/v1',epoch:'browser-e',frameId:'browser-image',imageTransformId:'authored-letterbox',
  featureStreamId:'browser-features',width:320,height:240,sourceWidth:640,sourceHeight:480,
  pixelTransform:{scale:.5,translateX:0,translateY:0,convention:'source-video-pixels-to-output-pixels',padding:'transparent-letterbox'},
  receiptClockId:'browser-performance-receipt',receiptClockDomain:'dom-performance',ordinalOrigin:'browser-callback-sequence-minus-one'});
const model={protocol:'walkthu-declared-ordinal-camera-model/v1',id:'authored-unmeasured-browser',width:320,height:240,
  K:[320,0,159.5,0,320,119.5,0,0,1],axes:'software-image-x-right-y-down-z-forward',intrinsicsProvenance:'explicit-developer-intrinsics-not-measured',distortion:'declared-zero-unmeasured',physicalCameraAxes:'unknown'};
const I=[1,0,0,0,1,0,0,0,1],angle=.035,R=[Math.cos(angle),0,Math.sin(angle),0,1,0,-Math.sin(angle),0,Math.cos(angle)];
function points(rotation,t){const p=[];for(let row=0;row<6;row++)for(let col=0;col<10;col++){
  const X=[(col-4.5)*.3,(row-2.5)*.3,5+((col*7+row*3)%11)*.32];
  const q=[0,1,2].map(i=>rotation.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*X[k],t[i]));
  const point={featureId:1+row*10+col,x:320*q[0]/q[2]+159.5,y:320*q[1]/q[2]+119.5};assert.ok(point.x>=0&&point.x<model.width&&point.y>=0&&point.y<model.height,'authored projection must be inside declared image');p.push(point);}return p;}
function fixture(){const runtime=createBrowserGaugeRuntime();let id=0;
 const send=(op,body={})=>runtime.accept({protocol:BROWSER_GAUGE_PROTOCOL,id:String(++id),owner,op,processingImplementationSha256:BROWSER_KERNEL_SHA256,...body});
 assert.equal(send('init',{source,model}).reason,'waiting-for-browser-feature-read');
 return {runtime,send};}
function frame(n,coordinates=[]){
 const receiptClock={id:'browser-performance-receipt',epoch:source.epoch,value:n*50+1,unit:'ms',domain:'dom-performance',semantics:'receipt-only',mappedSessionMs:n*50+1,mappingErrorMs:null,acquisitionQualified:false};
 const mediaClock={...receiptClock,id:'browser-video-media-time',value:n*.05,unit:'s',domain:'video-media-timeline',semantics:'presentation-media-time',mappedSessionMs:null};
 const captureClock={...receiptClock,id:'browser-video-source-reported-capture',value:n*50,semantics:'source-reported-acquisition'};
 const f={...source,width:320,height:240,stride:1280,format:'rgba8',nativeFrameId:null,intrinsics:null,extrinsics:null,callbackSequence:n+1,
   callbackFrameId:`${source.epoch}:callback-${n+1}`,receiptClock,mediaClock,presentationClock:null,captureClock,raw:{mediaTime:n*.05,captureTime:n*50},receivedSessionMs:n*50+1};
 const observations={protocol:'visual-feature-observations-v1',streamId:source.featureStreamId,state:coordinates.length?'observed':'seeded',
   coordinateUnit:'pixels',acquisitionQualification:'unknown',metricPose:null,walkingHeadingRad:null,
   provenance:{...f},observations:coordinates};
 return {frame:f,observations};
}
const page=(x,y)=>({documentId:'doc',assetId:'revision-1',pageIndex:0,width:1000,height:1000,xPct:x,yPct:y});
function primed(){const f=fixture();f.send('level',{level:'ground'});f.send('frame',frame(0));f.send('frame',frame(1,points(I,[0,0,0])));const seed=f.send('frame',frame(2,points(R,[.7,.04,.03])));assert.equal(seed.tracking?.phase,'provisional-seed',JSON.stringify({reason:seed.reason,phase:seed.tracking?.phase}));return f;}

test('isolated kernel graph has exact inverse browser provenance and explicit original vendor import aliases',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./kernel/sources.json',import.meta.url)));
 for(const row of manifest.rows){let body=readFileSync(new URL(row.storage==='repository-vendor'?'../../../../../../../'+row.repositoryPath:'./kernel/'+row.source,import.meta.url),'utf8');
  assert.equal(createHash('sha256').update(body).digest('hex'),row.derivedSha256);
  for(const[a,b]of row.replacements)body=body.replace(b,a);
  assert.equal(createHash('sha256').update(body).digest('hex'),row.originalSha256);}
 assert.deepEqual(manifest.rows.filter(r=>r.storage==='repository-vendor').map(r=>r.source),['ordinal-monocular-vo/vendor/jsfeat-linalg.cjs','visual-features/vendor/jsfeat-selected.cjs']);
 assert.equal(manifest.rows.filter(r=>r.replacements.length).length,5);assert.equal(manifest.numericalChanges,false);
 for(const row of manifest.rows)for(const[before,after]of row.replacements)assert.ok(row.source==='ordinal-monocular-streaming-bootstrap/frame-owner.mjs'||before.includes('vendor/')&&after.includes('/experiments/')&&after.endsWith(".cjs'"),'only exact vendor import aliases or browser owner provenance may differ');
});
test('browser source cannot use Go protocol, Expo receipt or a mismatched independently held model',()=>{
 for(const change of [{source:{...source,receiptClockId:'expo-js-performance'}},{model:{...model,width:160,height:120}}]){
  const f=createBrowserGaugeRuntime();assert.equal(f.accept({protocol:BROWSER_GAUGE_PROTOCOL,id:'i',op:'init',owner,source,model,processingImplementationSha256:BROWSER_KERNEL_SHA256,...change}).kind,'withdrawn');}
 const f=fixture(),v=frame(0);v.frame.receiptClock.id='expo-js-performance';assert.equal(f.send('frame',v).kind,'withdrawn');
});
test('real geometry seed and later PnP preserve full browser clock sidecar, unknown physical calibration and private tickets',()=>{
 const f=primed(),result=f.send('frame',frame(3,points(R,[.4,.04,.03])));
 assert.equal(result.kind,'camera-gauge');assert.equal(result.canConfirmCurrent,true);assert.equal(result.currentSource.sourceReadOrdinal,3);
 assert.equal(result.provenance.captureClock.id,'browser-video-source-reported-capture');assert.equal(result.provenance.mediaClock.domain,'video-media-timeline');
 for(const key of['positionM','metricScale','physicalUp','walkingHeadingRad'])assert.equal(result[key],null);
 assert.equal(result.calibrationQualified,false);assert.equal(result.hardwareQualified,false);assert.ok(!('confirmation'in result));assert.ok(!('pose'in result));
 assert.equal(f.send('confirm',{currentSource:{...result.currentSource,sourceReadOrdinal:2},fixEventId:'stale',page:page(.42,.492)}).reason,'stale-or-unavailable-browser-confirmation');
});
test('three explicit current worker-owned fixes project only a future current pose without exposing tickets or accepting caller poses',()=>{
 const f=primed();
 for(const [n,t]of[[3,[.4,.04,.03]],[4,[.6,.04,.03]],[5,[.4,.24,.03]]]){
  const result=f.send('frame',frame(n,points(R,t)));assert.equal(result.kind,'camera-gauge');
  const fixed=f.send('confirm',{currentSource:result.currentSource,parentReceiptProof:{sourceReceiptPerformanceMs:result.currentSource.receiptPerformanceMs,beforeSendPerformanceMs:result.currentSource.receiptPerformanceMs+1,maximumAgeMs:1000,authority:'parent-same-realm-receipt-age-not-acquisition'},fixEventId:`fix-${n}`,page:page(.5-.2*t[0],.5-.2*t[1])});
  assert.ok(['fix-captured','conditional-registration'].includes(fixed.planState.actionStatus));assert.equal(fixed.canConfirmCurrent,false);}
 const next=f.send('frame',frame(6,points(R,[.5,.14,.03])));assert.equal(next.conditionalPlan?.status,'conditional-projection');
 assert.ok(Math.abs(next.conditionalPlan.point.xPct-.4)<.001);assert.ok(Math.abs(next.conditionalPlan.point.yPct-.472)<.001);
 assert.equal(next.conditionalPlan.anchorDenominator,3);assert.equal(next.conditionalPlan.physicalUp,null);
});
test('original source read ordinals and exact skipped counts survive dropped worker deliveries',()=>{
 const f=fixture();f.send('frame',frame(3));const next=f.send('frame',frame(7));assert.equal(next.currentSource.sourceReadOrdinal,7);assert.equal(next.currentSource.requestSequence,2);
 assert.equal(next.kind,'status');assert.equal(f.send('frame',frame(7)).kind,'withdrawn');
});
test('an annotation on another page cannot silently reuse an old current ticket or register a different page',()=>{
 const f=primed();let r=f.send('frame',frame(3,points(R,[.4,.04,.03])));f.send('confirm',{currentSource:r.currentSource,parentReceiptProof:{sourceReceiptPerformanceMs:r.currentSource.receiptPerformanceMs,beforeSendPerformanceMs:r.currentSource.receiptPerformanceMs+1,maximumAgeMs:1000,authority:'parent-same-realm-receipt-age-not-acquisition'},fixEventId:'a',page:page(.42,.492)});
 r=f.send('frame',frame(4,points(R,[.6,.04,.03])));const other={...page(.38,.492),pageIndex:1};
 const rejected=f.send('confirm',{currentSource:r.currentSource,parentReceiptProof:{sourceReceiptPerformanceMs:r.currentSource.receiptPerformanceMs,beforeSendPerformanceMs:r.currentSource.receiptPerformanceMs+1,maximumAgeMs:1000,authority:'parent-same-realm-receipt-age-not-acquisition'},fixEventId:'b',page:other});assert.equal(rejected.planState.actionReason,'same-physical-page-required-not-adjacency');
});
test('unknown/lost current source withdraws usable confirmation and never adds a future seed to an earlier I-am-here',()=>{
 const f=fixture();f.send('level',{level:'ground'});const noPose=f.send('confirm',{currentSource:null,fixEventId:'early',page:page(.2,.2)});assert.equal(noPose.canConfirmCurrent,false);
 assert.equal(noPose.planState.anchorCount,0);f.send('frame',frame(0));f.send('frame',frame(1,points(I,[0,0,0])));f.send('frame',frame(2,points(R,[.7,.04,.03])));
 const pose=f.send('frame',frame(3,points(R,[.4,.04,.03])));assert.equal(pose.planState.anchorCount,0);
 const lost=f.send('frame',frame(4));assert.equal(lost.canConfirmCurrent,false);assert.equal(lost.conditionalPlan,null);assert.equal(lost.tracking.phase,'lost');
});
test('foreign feature stream, frame grid, raw buffer and owner are rejected before new authority',()=>{
 for(const mutate of[v=>v.observations.streamId='other',v=>v.observations.provenance.width=160,v=>v.frame.data=new Uint8Array(1)]){
  const f=fixture(),v=frame(0);mutate(v);assert.equal(f.send('frame',v).kind,'withdrawn');}
 const f=fixture();assert.equal(f.send('level',{owner:{...owner,ownerEpoch:'foreign'},level:'ground'}).kind,'withdrawn');
});

test('Worker distribution notice installation retains every complete source license verbatim',()=>{
 const scope={};installBrowserGaugeLicenseNotices(scope);assert.equal(scope.walkthuBrowserGaugeLicenseNotices,BROWSER_GAUGE_LICENSE_NOTICES);
 assert.ok(Object.isFrozen(BROWSER_GAUGE_LICENSE_NOTICES));assert.ok(BROWSER_GAUGE_LICENSE_NOTICES.length>=5);
 for(const notice of BROWSER_GAUGE_LICENSE_NOTICES){assert.equal(createHash('sha256').update(notice.text).digest('hex'),notice.sha256);
  for(const path of notice.sources)assert.equal(readFileSync(new URL(path,import.meta.url),'utf8'),notice.text);}
 const descriptor=Object.getOwnPropertyDescriptor(scope,'walkthuBrowserGaugeLicenseNotices');
 assert.equal(descriptor.writable,false);assert.equal(descriptor.configurable,false);
 assert.throws(()=>{scope.walkthuBrowserGaugeLicenseNotices=[];});
});
