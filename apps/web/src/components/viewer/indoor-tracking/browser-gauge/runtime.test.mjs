// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createBrowserGaugeRuntime, BROWSER_GAUGE_PROTOCOL, BROWSER_STREAMING_RESOURCES } from './runtime.mjs';
import { BROWSER_GAUGE_LICENSE_NOTICES, installBrowserGaugeLicenseNotices } from './license-notices.mjs';
import { BROWSER_KERNEL_SHA256 } from './processing-id.mjs';
import { createPlanTrackingSession } from './kernel/ordinal-monocular-plan-session/session.mjs';
import { createPlanTrackingSession as createOriginalSession } from '../../../../../../../experiments/ordinal-monocular-plan-session/session.mjs';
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
function fixture(currentOwner=owner,currentModel=model,resourcePolicy){const runtime=createBrowserGaugeRuntime({},resourcePolicy);let id=0;
 const send=(op,body={})=>runtime.accept({protocol:BROWSER_GAUGE_PROTOCOL,id:String(++id),owner:currentOwner,op,processingImplementationSha256:BROWSER_KERNEL_SHA256,...body});
 assert.equal(send('init',{source,model:currentModel}).reason,'waiting-for-browser-feature-read');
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
const unsupported = () => points(R,[.4,.04,.03]).map((p,i)=>({...p,x:20+i*97%280,y:20+i*71%200}));
const proof = currentSource => ({ sourceReceiptPerformanceMs:currentSource.receiptPerformanceMs,
 beforeSendPerformanceMs:currentSource.receiptPerformanceMs+1,maximumAgeMs:1000,
 authority:'parent-same-realm-receipt-age-not-acquisition' });
function primed(currentOwner=owner,currentModel=model){const f=fixture(currentOwner,currentModel);f.send('level',{level:'ground'});f.send('frame',frame(0));f.send('frame',frame(1,points(I,[0,0,0])));const seed=f.send('frame',frame(2,points(R,[.7,.04,.03])));assert.equal(seed.tracking?.phase,'provisional-seed',JSON.stringify({reason:seed.reason,phase:seed.tracking?.phase}));return f;}

test('isolated kernel graph has exact inverse browser provenance and explicit original vendor import aliases',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./kernel/sources.json',import.meta.url)));
 for(const row of manifest.rows){let body=readFileSync(new URL(row.storage==='repository-vendor'?'../../../../../../../'+row.repositoryPath:'./kernel/'+row.source,import.meta.url),'utf8');
  assert.equal(createHash('sha256').update(body).digest('hex'),row.derivedSha256);
  for(const[a,b]of row.replacements)body=body.replace(b,a);
  assert.equal(createHash('sha256').update(body).digest('hex'),row.originalSha256);}
 assert.deepEqual(manifest.rows.filter(r=>r.storage==='repository-vendor').map(r=>r.source),['ordinal-monocular-vo/vendor/jsfeat-linalg.cjs','visual-features/vendor/jsfeat-selected.cjs']);
 assert.equal(manifest.rows.filter(r=>r.replacements.length).length,5);assert.equal(manifest.numericalChanges,true);assert.equal(manifest.derivationNumericalChanges,false);
 assert.equal(manifest.baseCommit,'cbc4cf671078a736034bf766f4117c6c41ea585e');
 assert.equal(manifest.baseTree,'ca048ccbee90c49e361d5cabd29948f294db9150');assert.equal(manifest.resourcePolicyChanges,false);
 assert.equal(manifest.previousBrowserKernel.sourceBaseCommit,'ebce60600689a4a7d2ffd0c94f1b1c6f4f137249');
 assert.equal(manifest.previousBrowserKernel.manifestSha256,manifest.previousBrowserKernel.processingImplementationSha256);
 assert.equal(manifest.numericalChangeComparison,'previous-published-browser-kernel');
 assert.deepEqual(manifest.changedOriginalModules.map(row=>row.source),['ordinal-monocular-plan-session/session.mjs','ordinal-monocular-streaming-tracking/tracker.mjs','ordinal-monocular-tracking-v2/pnp.mjs']);
 assert.equal(manifest.changedOriginalModules[2].previousSha256,manifest.previousBrowserKernel.pnpOriginalSha256);
 assert.equal(manifest.changedOriginalModules[2].currentSha256,'134e0016431dc6585bb05b417aff851f857ac379d54c6c9300d8f2a27249a22a');
 assert.equal(manifest.numericalMethod.protocol,'walkthu-ordinal-fixed-map-six-point-pnp/v4-supported-initializer-refinement');
 assert.deepEqual(manifest.sourceSelector,{kind:'exact-git-tree',tree:manifest.baseTree});
 for(const row of manifest.rows){let body=readFileSync(new URL(row.storage==='repository-vendor'?'../../../../../../../'+row.repositoryPath:'./kernel/'+row.source,import.meta.url),'utf8');
  for(const[a,b]of row.replacements)body=body.replace(b,a);
  assert.equal(createHash('sha1').update('blob '+Buffer.byteLength(body)+'\0').update(body).digest('hex'),row.originalGitBlob);}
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
  assert.ok(['fix-captured','conditional-registration'].includes(fixed.planState.actionStatus));assert.equal(fixed.canConfirmCurrent,false);
  assert.equal(fixed.requestSequenceDomains.planFixedSource,'browser-numerical-plan-deliveries/v1');}
 const next=f.send('frame',frame(6,points(R,[.5,.14,.03])));assert.equal(next.conditionalPlan?.status,'conditional-projection');
 assert.ok(Math.abs(next.conditionalPlan.point.xPct-.4)<.001);assert.ok(Math.abs(next.conditionalPlan.point.yPct-.472)<.001);
 assert.equal(next.conditionalPlan.anchorDenominator,3);assert.equal(next.conditionalPlan.physicalUp,null);
});
test('a retry gap withdraws a registered projection and old confirmation until a fresh solved pose',()=>{
 const f=primed();
 for(const [n,t]of[[3,[.4,.04,.03]],[4,[.6,.04,.03]],[5,[.4,.24,.03]]]){
  const current=f.send('frame',frame(n,points(R,t)));assert.equal(current.kind,'camera-gauge');
  const fixed=f.send('confirm',{currentSource:current.currentSource,parentReceiptProof:proof(current.currentSource),
   fixEventId:`retry-fix-${n}`,page:page(.5-.2*t[0],.5-.2*t[1])});
  assert.ok(['fix-captured','conditional-registration'].includes(fixed.planState.actionStatus));
 }
 const prior=f.send('frame',frame(6,points(R,[.5,.14,.03])));
 assert.equal(prior.conditionalPlan.status,'conditional-projection');
 const gap=f.send('frame',frame(7,unsupported()));
 assert.equal(gap.tracking.phase,'retry-waiting');assert.equal(gap.canConfirmCurrent,false);
 assert.equal(gap.kind,'status');assert.equal(gap.conditionalPlan,null);assert.equal(gap.numericalMap.generation,0);
 assert.equal(gap.numericalMap.restartPending,false);assert.equal(gap.planState.anchorCount,3);
 assert.equal(gap.planState.registrationStatus,'conditional-registration');
 assert.equal(f.send('confirm',{currentSource:prior.currentSource,parentReceiptProof:proof(prior.currentSource),
  fixEventId:'stale-retry-fix',page:page(.4,.472)}).reason,'stale-or-unavailable-browser-confirmation');
 const fresh=f.send('frame',frame(8,points(R,[.52,.15,.03])));
 assert.equal(fresh.kind,'camera-gauge');assert.equal(fresh.canConfirmCurrent,true);
 assert.equal(fresh.currentSource.sourceReadOrdinal,8);assert.equal(fresh.numericalMap.generation,0);
 assert.equal(fresh.conditionalPlan.status,'conditional-projection');assert.equal(fresh.hardwareQualified,false);
});
test('unknown pixels during retry still reach ingress while skipping numerical work and withdrawing authority',()=>{
 const f=primed();assert.equal(f.send('frame',frame(3,points(R,[.4,.04,.03]))).kind,'camera-gauge');
 assert.equal(f.send('frame',frame(4,unsupported())).tracking.phase,'retry-waiting');
 const missing=frame(5);missing.observations.state='unknown';const absent=f.send('frame',missing);
 assert.equal(absent.reason,'browser-current-measurement-unavailable');assert.equal(absent.tracking,null);
 assert.equal(absent.canConfirmCurrent,false);assert.equal(absent.conditionalPlan,null);
 assert.equal(absent.diagnostics.numerical.heldPhase,'retry-waiting');assert.equal(absent.diagnostics.numerical.delivered,false);
 assert.equal(absent.diagnostics.numerical.pnpCallsThisInput,0);assert.equal(absent.diagnostics.ingress.readOrdinal,5);
 const returned=f.send('frame',frame(6,points(R,[.5,.04,.03])));
 assert.equal(returned.kind,'withdrawn');assert.equal(returned.reason,'browser-worker-contract-failed');
 const fresh=primed();fresh.send('frame',frame(3,points(R,[.4,.04,.03])));
 fresh.send('frame',frame(4,unsupported()));const noPixels=frame(5);noPixels.observations.state='unknown';fresh.send('frame',noPixels);
 const newIds=points(R,[.5,.04,.03]).map(p=>({...p,featureId:p.featureId+60}));
 const admitted=fresh.send('frame',frame(6,newIds));
 assert.equal(admitted.tracking.phase,'lost');assert.equal(admitted.reason,'pnp-insufficient-map-matches');
 assert.equal(admitted.diagnostics.numerical.mappedSupport.mappedMatches,0);
});
test('expired retry emits no new PnP result and closes the old plan before a fresh map',()=>{
 const f=primed();assert.equal(f.send('frame',frame(3,points(R,[.4,.04,.03]))).kind,'camera-gauge');
 assert.equal(f.send('frame',frame(4,unsupported())).tracking.phase,'retry-waiting');
 const expired=f.send('frame',frame(25,points(R,[.5,.04,.03])));
 assert.equal(expired.reason,'streaming-pnp-miss-retry-expired');assert.equal(expired.tracking.phase,'lost');
 assert.equal(expired.canConfirmCurrent,false);assert.equal(expired.conditionalPlan,null);
 assert.equal(expired.diagnostics.numerical.pnpCallsThisInput,0);assert.equal(expired.numericalMap.restartPending,true);
 assert.equal(expired.planState.closed,true);assert.equal(expired.planState.anchorCount,0);
 const next=f.send('frame',frame(26));assert.equal(next.numericalMap.generation,1);
 assert.equal(next.selectedPhysicalLevel,'ground');assert.equal(next.provenance.epoch,source.epoch);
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
test('measurement absence withdraws current confirmation without attaching a future seed to an earlier I-am-here',()=>{
 const f=fixture();f.send('level',{level:'ground'});const noPose=f.send('confirm',{currentSource:null,fixEventId:'early',page:page(.2,.2)});assert.equal(noPose.canConfirmCurrent,false);
 assert.equal(noPose.planState.anchorCount,0);f.send('frame',frame(0));f.send('frame',frame(1,points(I,[0,0,0])));f.send('frame',frame(2,points(R,[.7,.04,.03])));
 const pose=f.send('frame',frame(3,points(R,[.4,.04,.03])));assert.equal(pose.planState.anchorCount,0);
 const absent=f.send('frame',frame(4));assert.equal(absent.canConfirmCurrent,false);assert.equal(absent.conditionalPlan,null);assert.equal(absent.tracking,null);
 assert.equal(absent.reason,'browser-current-measurement-unavailable');assert.equal(absent.diagnostics.numerical.heldPhase,'tracking');assert.equal(absent.diagnostics.numerical.pnpCallsThisInput,0);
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


test('bounded diagnostics distinguish real map loss from a fresh software-map bootstrap',()=>{
 const f=primed();
 const cohort=points(R,[.4,.04,.03]).map((point,index)=>({...point,featureId:index<23?point.featureId:61+index-23}));
 const lostInput=frame(3,cohort);
 Object.assign(lostInput.observations,{reason:'current-pixel-observations-only',inputState:'tracked',inputReason:'pixel-correspondences-only',inputReadAttempt:3,
  quality:{seeded:0,previous:60,forwardAccepted:60,retained:60,retainedRatio:1},retiredFeatureIds:Array.from({length:37},(_,i)=>24+i),continuityResetReasons:[]});
 const lost=f.send('frame',lostInput);
 assert.equal(lost.canConfirmCurrent,false);assert.equal(lost.reason,'pnp-insufficient-map-matches');
 assert.equal(lost.diagnostics.numerical.currentInputConsumed,true);assert.equal(lost.diagnostics.numerical.pnpCallsThisInput,1);
 assert.deepEqual(lost.diagnostics.numerical.mappedSupport,{currentFeatures:60,mappedMatches:23,unmappedFeatures:37,prePoseLandmarkDenominator:60});
 assert.equal(lost.diagnostics.frontend.inputReason,'pixel-correspondences-only');assert.equal(lost.diagnostics.frontend.quality.retained,60);
 assert.equal(lost.diagnostics.frontend.retiredFeatureCount,37);assert.ok(!('retiredFeatureIds'in lost.diagnostics.frontend));
 const next=frame(4);Object.assign(next.observations,{state:'unknown',inputState:'unknown',inputReason:'repeated-pixels-capture-freshness-unknown',
  reason:'x'.repeat(201),quality:{seeded:81,previous:0,forwardAccepted:0,retained:0,retainedRatio:null}});
 const terminal=f.send('frame',next);assert.equal(terminal.reason,'waiting-for-current-features');assert.equal(terminal.tracking.actualPnPCalls,0);
 assert.equal(terminal.diagnostics.numerical.currentInputConsumed,true);assert.equal(terminal.diagnostics.numerical.pnpCallsThisInput,0);
 assert.equal(terminal.diagnostics.numerical.mappedSupport,null);assert.equal(terminal.diagnostics.numerical.delivered,true);
 assert.equal(terminal.diagnostics.frontend.inputReason,'repeated-pixels-capture-freshness-unknown');
 assert.equal(terminal.diagnostics.frontend.reason,null);assert.equal(terminal.diagnostics.frontend.quality,null);
 assert.equal(terminal.canConfirmCurrent,false);assert.equal(terminal.conditionalPlan,null);
 assert.equal(lost.numericalMap.restartPending,true);assert.equal(lost.planState.closed,true);
 assert.equal(terminal.numericalMap.generation,1);assert.equal(terminal.numericalMap.restartPending,false);
 assert.notEqual(terminal.numericalMap.ownerEpoch,owner.ownerEpoch);
 assert.equal(terminal.diagnostics.numerical.requestSequence,1);assert.equal(terminal.diagnostics.numerical.readOrdinal,4);
 assert.equal(terminal.diagnostics.numerical.skippedReadAttempts,4);
});

test('unchanged direct canonical owner still loses on an empty post-seed measurement, preserving the original baseline',()=>{
 const direct=createPlanTrackingSession({epoch:source.epoch,ownerEpoch:owner.ownerEpoch,imageFrameId:source.frameId,
  pixelTransformId:source.imageTransformId,processingImplementationSha256:BROWSER_KERNEL_SHA256,model,featureLineageContract:'monotonic-mint/v1'});
 const read=(n,coordinates=[])=>direct.accept({protocol:'walkthu-browser-monocular-ordinal/v1',epoch:source.epoch,ownerEpoch:owner.ownerEpoch,
  requestId:`${owner.ownerEpoch}:request:${n+1}`,requestSequence:n+1,readOrdinal:n,skippedReadAttempts:0,imageFrameId:source.frameId,
  processingImplementationSha256:BROWSER_KERNEL_SHA256,pixelTransformId:source.imageTransformId,modelKey:direct.modelKey,width:320,height:240,
  axes:'software-image-x-right-y-down-z-forward',receipt:{id:'browser-performance-receipt',epoch:source.epoch,unit:'ms',semantics:'receipt-only',beforeMs:n*50+1,afterMs:n*50+1},
  captureClock:null,rawCaptureTimestampNs:null,nativeFrameId:null,sourceCameraOrdinal:null,features:coordinates.map(p=>({id:p.featureId,point:[p.x,p.y]}))});
 read(0);read(1,points(I,[0,0,0]));assert.equal(read(2,points(R,[.7,.04,.03])).tracking.phase,'provisional-seed');
 const lost=read(3);assert.equal(lost.tracking.phase,'lost');assert.equal(lost.tracking.actualPnPCalls,1);
 assert.equal(lost.tracking.reason,'pnp-insufficient-map-matches');assert.equal(lost.tracking.counts.mappedMatches,0);direct.close();
});

test('post-seed absence validates every ingress while numerical delivery keeps original source ordinals and exact skipped reads',()=>{
 const f=primed(),first=f.send('frame',frame(3));
 assert.equal(first.diagnostics.ingress.validated,true);assert.equal(first.diagnostics.ingress.requestSequence,4);
 assert.equal(first.diagnostics.numerical.delivered,false);assert.equal(first.diagnostics.numerical.lastDeliveredRequestSequence,3);
 assert.equal(first.diagnostics.numerical.lastDeliveredReadOrdinal,2);assert.equal(first.diagnostics.numerical.currentInputConsumed,false);
 assert.equal(first.diagnostics.numerical.pnpCallsThisInput,0);assert.equal(first.tracking,null);
 const missing=frame(6);missing.observations.state='unknown';const second=f.send('frame',missing);
 assert.equal(second.diagnostics.ingress.requestSequence,5);assert.equal(second.diagnostics.ingress.readOrdinal,6);assert.equal(second.diagnostics.ingress.skippedReadAttempts,2);
 const fresh=points(R,[.4,.04,.03]).map(p=>({...p,featureId:p.featureId+60}));const next=f.send('frame',frame(9,fresh));
 assert.equal(next.diagnostics.ingress.requestDomain,'browser-worker-ingress-reads/v1');assert.equal(next.diagnostics.ingress.requestSequence,6);
 assert.equal(next.diagnostics.numerical.requestDomain,'browser-numerical-plan-deliveries/v1');assert.equal(next.diagnostics.numerical.requestSequence,4);
 assert.equal(next.diagnostics.numerical.readOrdinal,9);assert.equal(next.diagnostics.numerical.skippedReadAttempts,6);
 assert.equal(next.diagnostics.numerical.currentInputConsumed,true);assert.equal(next.diagnostics.numerical.pnpCallsThisInput,1);
 assert.equal(next.reason,'pnp-insufficient-map-matches');assert.equal(next.diagnostics.numerical.mappedSupport.mappedMatches,0);
 assert.equal(next.currentSource.requestSequence,6);assert.equal(next.currentSource.callbackSequence,10);
 assert.equal(next.requestSequenceDomains.currentSource,next.diagnostics.ingress.requestDomain);
 assert.equal(next.requestSequenceDomains.planFixedSource,next.diagnostics.numerical.requestDomain);
 assert.equal(next.provenance.epoch,source.epoch);assert.equal(next.provenance.receiptClock.epoch,source.epoch);
 assert.equal(next.canConfirmCurrent,false);assert.equal(next.conditionalPlan,null);
});

test('post-seed absence retires IDs at ingress so their later reuse withdraws before numerical admission',()=>{
 const f=primed();assert.equal(f.send('frame',frame(3)).diagnostics.numerical.delivered,false);
 const invalid=f.send('frame',frame(4,points(R,[.4,.04,.03])));assert.equal(invalid.kind,'withdrawn');
 assert.equal(invalid.currentSource,null);assert.equal(invalid.canConfirmCurrent,false);assert.equal(invalid.conditionalPlan,null);
});

test('empty absence still enforces original source-clock monotonicity before any solver skip',()=>{
 const f=primed(),invalid=frame(3);invalid.frame.receiptClock.value=50;
 assert.equal(f.send('frame',invalid).kind,'withdrawn');
});

test('explicit legacy profile retains original bootstrap counters and4096-frame source budget',()=>{
 const f=fixture(owner,model,{...BROWSER_STREAMING_RESOURCES,maxAcceptedFrames:4096,maxReceivedCalls:8192});let last;
 for(let n=0;n<4096;n++){
  last=f.send('frame',frame(n));assert.equal(last.diagnostics.ingress.requestSequence,n+1);
  assert.equal(last.diagnostics.numerical.delivered,true);assert.equal(last.diagnostics.numerical.requestSequence,n+1);
  assert.equal(last.diagnostics.numerical.skippedReadAttempts,0);assert.equal(last.tracking.acceptedRequests,n+1);
 }
 assert.equal(last.tracking.phase,'waiting');assert.equal(last.tracking.actualPnPCalls,0);
 assert.equal(f.send('frame',frame(4096)).kind,'withdrawn');
});

test('a current private ticket becomes unavailable immediately on absence and cannot attach to a later source',()=>{
 const f=primed(),pose=f.send('frame',frame(3,points(R,[.4,.04,.03])));assert.equal(pose.canConfirmCurrent,true);
 const absent=frame(4);absent.observations.state='unknown';const unavailable=f.send('frame',absent);
 assert.equal(unavailable.canConfirmCurrent,false);assert.equal(unavailable.conditionalPlan,null);assert.equal(unavailable.tracking,null);
 const fix=f.send('confirm',{currentSource:pose.currentSource,parentReceiptProof:{sourceReceiptPerformanceMs:pose.currentSource.receiptPerformanceMs,
  beforeSendPerformanceMs:pose.currentSource.receiptPerformanceMs+1,maximumAgeMs:1000,authority:'parent-same-realm-receipt-age-not-acquisition'},fixEventId:'too-late',page:page(.42,.492)});
 assert.equal(fix.reason,'stale-or-unavailable-browser-confirmation');assert.equal(fix.planState.anchorCount,0);
});

function fixCurrent(f,result,id,t){
 return f.send('confirm',{currentSource:result.currentSource,parentReceiptProof:{sourceReceiptPerformanceMs:result.currentSource.receiptPerformanceMs,
  beforeSendPerformanceMs:result.currentSource.receiptPerformanceMs+1,maximumAgeMs:1000,authority:'parent-same-realm-receipt-age-not-acquisition'},
  fixEventId:id,page:page(.5-.2*t[0],.5-.2*t[1])});
}
const cohort=(rotation,t,offset)=>points(rotation,t).map(p=>({...p,featureId:p.featureId+offset}));

test('real LOST retires the old registration and requires a new gauge, fresh PnP and three new fixes',()=>{
 const f=primed();let oldPose;
 for(const[n,t]of[[3,[.4,.04,.03]],[4,[.6,.04,.03]],[5,[.4,.24,.03]]]){
  oldPose=f.send('frame',frame(n,points(R,t)));
  assert.ok(['fix-captured','conditional-registration'].includes(fixCurrent(f,oldPose,`old-${n}`,t).planState.actionStatus));
 }
 const projected=f.send('frame',frame(6,points(R,[.5,.14,.03])));
 assert.equal(projected.conditionalPlan.status,'conditional-projection');
 const lost=f.send('frame',frame(7,cohort(R,[.5,.14,.03],60)));
 assert.equal(lost.tracking.phase,'lost');assert.equal(lost.diagnostics.numerical.pnpCallsThisInput,1);
 assert.equal(lost.planState.closed,true);assert.equal(lost.planState.anchorCount,0);
 assert.equal(lost.planState.registrationStatus,'unknown');assert.equal(lost.conditionalPlan,null);assert.equal(lost.canConfirmCurrent,false);
 const restarted=f.send('frame',frame(8));
 assert.equal(restarted.numericalMap.generation,1);assert.notEqual(restarted.numericalMap.ownerEpoch,owner.ownerEpoch);
 assert.equal(restarted.selectedPhysicalLevel,'ground');assert.equal(restarted.planState.level.id,'ground');
 assert.equal(restarted.diagnostics.ingress.requestSequence,9);assert.equal(restarted.diagnostics.numerical.requestSequence,1);
 assert.equal(restarted.diagnostics.numerical.skippedReadAttempts,8);assert.equal(restarted.provenance.epoch,source.epoch);
 assert.equal(restarted.provenance.receiptClock.epoch,source.epoch);assert.equal(restarted.currentSource.sourceReadOrdinal,8);
 assert.equal(restarted.tracking.actualPnPCalls,0);assert.equal(restarted.planState.anchorCount,0);
 f.send('frame',frame(9,cohort(I,[0,0,0],120)));
 const seed=f.send('frame',frame(10,cohort(R,[.7,.04,.03],120)));
 assert.equal(seed.tracking.phase,'provisional-seed');assert.equal(seed.canConfirmCurrent,false);
 let current=f.send('frame',frame(11,cohort(R,[.4,.04,.03],120)));
 assert.equal(current.canConfirmCurrent,true);assert.equal(current.diagnostics.numerical.pnpCallsThisInput,1);
 assert.notDeepEqual(current.currentSource.numericalMap,projected.currentSource.numericalMap);
 assert.equal(fixCurrent(f,projected,'stale-old-ticket',[.5,.14,.03]).reason,'stale-or-unavailable-browser-confirmation');
 current=f.send('frame',frame(12,cohort(R,[.4,.04,.03],120)));
 const replay=fixCurrent(f,current,'old-3',[.4,.04,.03]);
 assert.equal(replay.reason,'duplicate-browser-fix-event');assert.equal(replay.planState.anchorCount,0);
 for(const[n,t]of[[13,[.4,.04,.03]],[14,[.6,.04,.03]],[15,[.4,.24,.03]]]){
  current=f.send('frame',frame(n,cohort(R,t,120)));
  const fixed=fixCurrent(f,current,`new-${n}`,t);
  assert.equal(fixed.planState.anchorCount,n-12);
  assert.equal(fixed.planState.fixedSource.ownerEpoch,current.numericalMap.ownerEpoch);
  assert.equal(fixed.planState.fixedSource.epoch,source.epoch);
  assert.equal(fixed.planState.fixedSource.readOrdinal,n);
 }
 const future=f.send('frame',frame(16,cohort(R,[.5,.14,.03],120)));
 assert.equal(future.conditionalPlan.status,'conditional-projection');assert.equal(future.conditionalPlan.anchorDenominator,3);
 assert.equal(future.numericalMap.generation,1);assert.equal(future.hardwareQualified,false);assert.equal(future.metricScale,null);
});

test('new-map admission keeps retired ingress IDs and clock rollback terminal',()=>{
 for(const invalidate of ['id','clock']){
  const f=primed();const lost=f.send('frame',frame(3,cohort(R,[.4,.04,.03],60)));
  assert.equal(lost.tracking.phase,'lost');
  const next=frame(4,cohort(I,[0,0,0],120));
  if(invalidate==='id')next.observations.observations=points(I,[0,0,0]);
  else next.frame.receiptClock.value=1;
  const invalid=f.send('frame',next);assert.equal(invalid.kind,'withdrawn');
  assert.equal(invalid.numericalMap.generation,0);assert.equal(invalid.currentSource,null);assert.equal(invalid.conditionalPlan,null);
 }
});

test('causal loss recovery has identical prefixes and cannot consume a future read early',()=>{
 const prefix=[frame(0),frame(1,points(I,[0,0,0])),frame(2,points(R,[.7,.04,.03])),frame(3,cohort(R,[.4,.04,.03],60)),
  frame(7,cohort(I,[0,0,0],120)),frame(8,cohort(R,[.7,.04,.03],120))];
 const run=extra=>{const runtime=createBrowserGaugeRuntime({now:()=>0});let id=0;
  const send=(op,body={})=>runtime.accept({protocol:BROWSER_GAUGE_PROTOCOL,id:String(++id),owner,op,processingImplementationSha256:BROWSER_KERNEL_SHA256,...body});
  send('init',{source,model});send('level',{level:'ground'});
  return [...prefix,...extra].map(input=>send('frame',input));};
 const short=run([]),long=run([frame(9,cohort(R,[.4,.04,.03],120))]);
 assert.deepEqual(short,long.slice(0,short.length));assert.equal(short.at(-1).tracking.phase,'provisional-seed');
 assert.equal(long.at(-1).canConfirmCurrent,true);assert.equal(short.at(-1).numericalMap.generation,1);
 assert.equal(short.at(-2).diagnostics.numerical.skippedReadAttempts,7);
});

test('software map names stay bounded and distinct from any supported initial owner epoch',()=>{
 for(const ownerEpoch of ['browser-map-generation:1','o'.repeat(256)]){
  const f=primed({...owner,ownerEpoch});assert.equal(f.send('frame',frame(3,cohort(R,[.4,.04,.03],60))).tracking.phase,'lost');
  const next=f.send('frame',frame(4,cohort(I,[0,0,0],120)));
  assert.equal(next.numericalMap.generation,1);assert.notEqual(next.numericalMap.ownerEpoch,ownerEpoch);
  assert.ok(next.numericalMap.ownerEpoch.length<=256);assert.equal(next.kind,'status');
  assert.equal(next.owner.ownerEpoch,ownerEpoch);assert.equal(next.provenance.epoch,source.epoch);
 }
});

test('source contract failure remains withdrawn instead of creating a new map generation',()=>{
 const f=primed(),bad=frame(3,points(R,[.4,.04,.03]));bad.frame.imageTransformId='foreign';
 assert.equal(f.send('frame',bad).kind,'withdrawn');
 const later=f.send('frame',frame(4,cohort(I,[0,0,0],60)));
 assert.equal(later.kind,'withdrawn');assert.equal(later.numericalMap.generation,0);
 assert.equal(later.currentSource,null);assert.equal(later.canConfirmCurrent,false);
});

test('a caller cannot mutate the initial model declaration used by later maps',()=>{
 const mutable={...model,K:[...model.K]},f=primed(owner,mutable);
 mutable.width=160;mutable.height=120;mutable.K[0]=0;mutable.id='foreign-mutated-declaration';
 const lost=f.send('frame',frame(3,cohort(R,[.4,.04,.03],60)));
 assert.equal(lost.tracking.phase,'lost');
 const fresh=f.send('frame',frame(4,cohort(I,[0,0,0],120)));
 assert.equal(fresh.numericalMap.generation,1);assert.equal(fresh.reason,'waiting-for-common-chronological-anchor');
 assert.equal(fresh.diagnostics.numerical.currentInputConsumed,true);
 const seed=f.send('frame',frame(5,cohort(R,[.7,.04,.03],120)));
 assert.equal(seed.tracking.phase,'provisional-seed');
 const pose=f.send('frame',frame(6,cohort(R,[.4,.04,.03],120)));
 assert.equal(pose.canConfirmCurrent,true);assert.equal(pose.provenance.width,model.width);
 assert.equal(pose.provenance.epoch,source.epoch);assert.equal(pose.provenance.receiptClock.epoch,source.epoch);
});


test('browser selects count-limited longer resources and admits source history beyond4096',()=>{
 assert.deepEqual(BROWSER_STREAMING_RESOURCES,{protocol:'walkthu-streaming-resource-policy/v1',maxAcceptedFrames:1000000,maxReceivedCalls:2000000,maxSuccessfulFixEvents:4096});
 const f=fixture();let result;
 for(let n=0;n<4097;n++)result=f.send('frame',frame(n));
 assert.equal(result.kind,'status');assert.equal(result.diagnostics.ingress.requestSequence,4097);
 assert.equal(result.diagnostics.numerical.currentInputConsumed,true);assert.equal(result.tracking.acceptedRequests,4097);
 assert.equal(result.currentSource.sourceReadOrdinal,4096);assert.equal(result.provenance.epoch,source.epoch);
 assert.equal(result.canConfirmCurrent,false);assert.equal(result.conditionalPlan,null);assert.equal(result.metricScale,null);
 const bad=frame(4097);bad.frame.receiptClock.value=0;
 assert.equal(f.send('frame',bad).kind,'withdrawn');
});

test('global fix capacity and duplicate history survive reset, level change and map recovery',()=>{
 const policy={...BROWSER_STREAMING_RESOURCES,maxAcceptedFrames:50,maxReceivedCalls:100,maxSuccessfulFixEvents:2};
 const f=fixture(owner,model,policy);policy.maxSuccessfulFixEvents=50;
 f.send('level',{level:'ground'});f.send('frame',frame(0));f.send('frame',frame(1,points(I,[0,0,0])));
 assert.equal(f.send('frame',frame(2,points(R,[.7,.04,.03]))).tracking.phase,'provisional-seed');
 let current=f.send('frame',frame(3,points(R,[.4,.04,.03])));
 assert.equal(fixCurrent(f,current,'bounded-A',[.4,.04,.03]).successfulFixEventCount,1);
 f.send('reset-registration');current=f.send('frame',frame(4,points(R,[.6,.04,.03])));
 assert.equal(fixCurrent(f,current,'bounded-B',[.6,.04,.03]).successfulFixEventCount,2);
 assert.equal(f.send('frame',frame(5,cohort(R,[.6,.04,.03],60))).tracking.phase,'lost');
 f.send('level',{level:null});const restarted=f.send('frame',frame(6));
 assert.equal(restarted.numericalMap.generation,1);assert.equal(restarted.selectedPhysicalLevel,null);assert.equal(restarted.planState.level,null);
 f.send('level',{level:'upper'});f.send('frame',frame(7,cohort(I,[0,0,0],120)));
 assert.equal(f.send('frame',frame(8,cohort(R,[.7,.04,.03],120))).tracking.phase,'provisional-seed');
 current=f.send('frame',frame(9,cohort(R,[.4,.04,.03],120)));
 assert.equal(fixCurrent(f,current,'bounded-A',[.4,.04,.03]).reason,'duplicate-browser-fix-event');
 current=f.send('frame',frame(10,cohort(R,[.6,.04,.03],120)));
 const capped=fixCurrent(f,current,'bounded-C',[.6,.04,.03]);
 assert.equal(capped.reason,'browser-fix-event-capacity-exhausted');assert.equal(capped.successfulFixEventCount,2);
 assert.equal(capped.planState.anchorCount,0);assert.equal(capped.resourcePolicy.maxSuccessfulFixEvents,2);
 assert.equal(capped.canConfirmCurrent,false);assert.equal(capped.conditionalPlan,null);
 assert.equal(f.send('frame',frame(11,cohort(R,[.6,.04,.03],180))).tracking.phase,'lost');
 f.send('level',{level:'upper-two'});const second=f.send('frame',frame(12));
 assert.equal(second.numericalMap.generation,2);assert.notEqual(second.numericalMap.ownerEpoch,restarted.numericalMap.ownerEpoch);
 assert.equal(second.planState.level.id,'upper-two');assert.equal(second.provenance.epoch,source.epoch);
 assert.equal(second.diagnostics.ingress.requestSequence,13);assert.equal(second.tracking.actualPnPCalls,0);
 f.send('frame',frame(13,cohort(I,[0,0,0],240)));
 assert.equal(f.send('frame',frame(14,cohort(R,[.7,.04,.03],240))).tracking.phase,'provisional-seed');
 const secondPose=f.send('frame',frame(15,cohort(R,[.4,.04,.03],240)));
 assert.equal(secondPose.canConfirmCurrent,true);
 assert.equal(fixCurrent(f,current,'old-map-reference',[.6,.04,.03]).reason,'stale-or-unavailable-browser-confirmation');
 current=f.send('frame',frame(16,cohort(R,[.6,.04,.03],240)));
 assert.equal(fixCurrent(f,current,'bounded-B',[.6,.04,.03]).reason,'duplicate-browser-fix-event');
 current=f.send('frame',frame(17,cohort(R,[.4,.24,.03],240)));
 const stillCapped=fixCurrent(f,current,'bounded-D',[.4,.24,.03]);
 assert.equal(stillCapped.reason,'browser-fix-event-capacity-exhausted');assert.equal(stillCapped.successfulFixEventCount,2);
 assert.equal(stillCapped.planState.anchorCount,0);assert.equal(stillCapped.conditionalPlan,null);
});


test('original and derived compiled bodies have equivalent geometry/fix/projection prefixes',()=>{
 const options={epoch:source.epoch,ownerEpoch:owner.ownerEpoch,imageFrameId:source.frameId,pixelTransformId:source.imageTransformId,
  processingImplementationSha256:BROWSER_KERNEL_SHA256,model,featureLineageContract:'monotonic-mint/v1'};
 const original=createOriginalSession(options,BROWSER_STREAMING_RESOURCES), derived=createPlanTrackingSession(options,BROWSER_STREAMING_RESOURCES);
 const normalize=value=> typeof value==='string'?value==='expo-js-performance'?'browser-performance-receipt':value==='walkthu-go-monocular-ordinal/v1'?'walkthu-browser-monocular-ordinal/v1':value:
  Array.isArray(value)?value.map(normalize):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,child])=>[key,normalize(child)])):value;
 original.setPhysicalLevel('ground');derived.setPhysicalLevel('ground');
 for(const[n,t]of[[0,null],[1,[0,0,0]],[2,[.7,.04,.03]],[3,[.4,.04,.03]],[4,[.6,.04,.03]],[5,[.4,.24,.03]],[6,[.5,.14,.03]]]) {
  const coordinates=t===null?[]:points(n===1?I:R,t), rows=[original,derived].map((session,index)=>session.accept({
   protocol:index?'walkthu-browser-monocular-ordinal/v1':'walkthu-go-monocular-ordinal/v1',epoch:source.epoch,ownerEpoch:owner.ownerEpoch,
   requestId:`${owner.ownerEpoch}:request:${n+1}`,requestSequence:n+1,readOrdinal:n,skippedReadAttempts:0,imageFrameId:source.frameId,
   processingImplementationSha256:BROWSER_KERNEL_SHA256,pixelTransformId:source.imageTransformId,modelKey:session.modelKey,width:320,height:240,
   axes:'software-image-x-right-y-down-z-forward',receipt:{id:index?'browser-performance-receipt':'expo-js-performance',epoch:source.epoch,unit:'ms',semantics:'receipt-only',beforeMs:n*50+1,afterMs:n*50+1},
   captureClock:null,rawCaptureTimestampNs:null,nativeFrameId:null,sourceCameraOrdinal:null,features:coordinates.map(p=>({id:p.featureId,point:[p.x,p.y]}))}));
  assert.deepEqual(normalize(rows[0]),rows[1]);
  if(n>=3&&n<=5) {const fixes=[original,derived].map((session,index)=>session.confirmHere({confirmation:rows[index].confirmation,fixEventId:`equivalent-${n}`,page:page(.5-.2*t[0],.5-.2*t[1])}));
   assert.deepEqual(normalize(fixes[0]),fixes[1]);assert.equal(fixes[1].anchorCount,n-2);}
  if(n===6)assert.equal(rows[1].projection.status,'conditional-projection');
 }
});
