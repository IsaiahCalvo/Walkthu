import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStreamingMonocularBootstrap,STREAMING_BOOTSTRAP_POLICY} from './bootstrap.mjs';
import {createStreamingFrameOwner} from './frame-owner.mjs';
import {STREAM_CONFIG,scene,packet,withIds} from './fixtures.mjs';
function stationary(count) {
  const b=createStreamingMonocularBootstrap(STREAM_CONFIG),s=scene();let result;
  for(let n=1;n<=count;n++)result=b.accept(packet(b.modelKey,s.anchor,n));
  return {b,s,result};
}
test('the stronger mint contract is explicit and cannot be a caller verified-seed option',()=>{
  const {featureLineageContract,...old}=STREAM_CONFIG;
  assert.throws(()=>createStreamingMonocularBootstrap(old),/exact-data-fields/);
  assert.throws(()=>createStreamingMonocularBootstrap({...STREAM_CONFIG,featureLineageContract:'arbitrary-IDs'}));
  assert.throws(()=>createStreamingMonocularBootstrap({...STREAM_CONFIG,verifiedSeed:{verified:true}}));
});
test('eighty actual stationary inputs wait beyond the old sixteen-frame owner without resets',()=>{
  const {b,result}=stationary(80);
  assert.equal(result.phase,'waiting');assert.equal(result.acceptedRequests,80);
  assert.equal(result.consumed.acceptedRequests,80);assert.equal(result.consumed.lastReadOrdinal,79);
  assert.equal(result.sourceCurrent.requestSequence,80);assert.equal(result.actualSolverCalls,79);
  assert.equal(result.proposal,null);assert.equal(b.snapshot().sourceCurrent,null);
});
test('real motion after the stationary prefix produces one causal current two-view proposal',()=>{
  const {b,s}=stationary(80),r=b.accept(packet(b.modelKey,s.current,81));
  assert.equal(r.phase,'completed',r.reason);assert.equal(r.acceptedRequests,81);
  assert.equal(r.proposal.current.requestSequence,81);assert.equal(r.proposal.current.readOrdinal,80);
  assert.equal(r.proposal.anchor.requestSequence,18);assert.equal(r.proposal.anchor.readOrdinal,17);
  assert.equal(r.proposal.current.requestId,`${STREAM_CONFIG.ownerEpoch}:request:81`);
  assert.ok(r.proposal.points.length>=24);assert.equal(r.proposal.accepted,true);
  assert.equal(r.proposal.scale,'unit-baseline-gauge-not-metres');assert.equal(r.actualSeedConsumptionVerified,false);
  assert.equal(r.visualMapReady,false);assert.equal(r.retainedFrames,0);
});
test('the rolling window evicts actual old frames and never stores more than sixty-four',()=>{
  const {result}=stationary(100);
  assert.equal(result.retainedFrames,64);assert.equal(result.evictedAnchors,36);
  assert.equal(result.attemptedPair.anchor.requestSequence,37);
  assert.equal(result.attemptedPair.current.requestSequence,100);
});
test('an accepted proposal is never replayed and no future raw getter is consulted to reseed',()=>{
  const {b,s}=stationary(2),first=b.accept(packet(b.modelKey,s.current,3));assert.ok(first.proposal);
  const hostile={get protocol(){throw Error('must-not-read-after-completion');}};
  for(let i=0;i<4;i++) {const r=b.accept(hostile);assert.equal(r.phase,'completed');assert.equal(r.proposal,null);assert.equal(r.sourceCurrent,null);}
  assert.equal(b.snapshot().acceptedRequests,3);assert.equal(b.snapshot().lastConsumedSource.requestSequence,3);
});
test('explicit close cannot create or replay authority and cannot resume the source',()=>{
  const {b}=stationary(2);b.close();
  const r=b.accept({get protocol(){throw Error('closed-read');}});
  assert.equal(r.phase,'retired');assert.equal(r.proposal,null);assert.equal(r.sourceCurrent,null);
  assert.equal(r.lastConsumedSource.requestSequence,2);
});
test('current source is distinct from the held watermark in snapshots and failures',()=>{
  const {b,s}=stationary(2);const snap=b.snapshot();assert.equal(snap.sourceCurrent,null);
  assert.equal(snap.lastConsumedSource.requestSequence,2);
  const wrong=packet(b.modelKey,s.current,3);wrong.modelKey='foreign';
  const r=b.accept(wrong);assert.equal(r.phase,'failed');assert.equal(r.sourceCurrent,null);
  assert.equal(r.lastConsumedSource.requestSequence,2);assert.equal(r.proposal,null);
});
test('historical and current frames are privately owned before caller mutations',()=>{
  const b=createStreamingMonocularBootstrap(STREAM_CONFIG),s=scene(),first=packet(b.modelKey,s.anchor);
  b.accept(first);first.features[0].id=10000;first.features[0].point[0]=0;
  const current=packet(b.modelKey,s.current,2),r=b.accept(current);assert.ok(r.proposal,r.reason);
  current.features[0].point[0]=0;assert.notEqual(r.proposal.current.features[0].point[0],0);
  assert.equal(r.proposal.anchor.features[0].id,0);assert.equal(Object.isFrozen(r.proposal),true);
});
test('request replay cannot reset chronology or recover on the later nominal sequence',()=>{
  const {b,s}=stationary(20),r=b.accept(packet(b.modelKey,s.current,20));
  assert.equal(r.phase,'failed');assert.match(r.reason,/request-or-read-order-conflict/);
  assert.equal(b.accept(packet(b.modelKey,s.current,21)).phase,'failed');assert.equal(b.snapshot().acceptedRequests,20);
});
test('supplied skipped read ordinals and request IDs are retained rather than rebased to zero',()=>{
  const owner=createStreamingFrameOwner(STREAM_CONFIG),s=scene();
  const a=owner.accept(packet(owner.modelKey,s.anchor,1,10));assert.equal(a.readOrdinal,10);
  const next=packet(owner.modelKey,s.anchor,2,12);next.skippedReadAttempts=1;
  const r=owner.accept(next);assert.equal(r.readOrdinal,12);assert.equal(r.requestSequence,2);assert.equal(r.skippedReadAttempts,1);
  assert.equal(r.requestId,`${STREAM_CONFIG.ownerEpoch}:request:2`);assert.equal(r.sourceCameraOrdinal,null);
});
test('genuine ID zero persists without remapping or a false source-ID claim',()=>{
  const owner=createStreamingFrameOwner(STREAM_CONFIG),s=scene();
  assert.equal(owner.accept(packet(owner.modelKey,s.anchor)).features[0].id,0);
  assert.equal(owner.accept(packet(owner.modelKey,s.current,2)).features[0].id,0);
});
test('empty accepted input retires all alive IDs and old IDs cannot return',()=>{
  const {b,s}=stationary(1);b.accept(packet(b.modelKey,[],2));
  const r=b.accept(packet(b.modelKey,s.current,3));assert.equal(r.phase,'failed');
  assert.match(r.reason,/streaming-feature-lineage/);assert.equal(r.proposal,null);
});
test('legitimate monotonic churn beyond the original retired-set capacity stays bounded',()=>{
  const b=createStreamingMonocularBootstrap(STREAM_CONFIG),s=scene();let r;
  for(let i=0;i<60;i++)r=b.accept(packet(b.modelKey,withIds(s.anchor,i*60),i+1));
  assert.equal(r.phase,'waiting');assert.equal(r.acceptedRequests,60);assert.equal(r.actualSolverCalls,0);
  assert.equal(r.retainedFrames,60);assert.equal(r.proposal,null);
});
test('within-frame arrival order does not have to match numeric mint order',()=>{
  const owner=createStreamingFrameOwner(STREAM_CONFIG),s=scene();
  const f=[s.anchor[2],s.anchor[0],s.anchor[1]];
  assert.deepEqual(owner.accept(packet(owner.modelKey,f)).features.map(p=>p.id),[2,0,1]);
  assert.deepEqual(owner.accept(packet(owner.modelKey,f,2)).features.map(p=>p.id),[2,0,1]);
});
test('a missing old mint cannot resurrect even with apparently valid new IDs beside it',()=>{
  const owner=createStreamingFrameOwner(STREAM_CONFIG),s=scene();owner.accept(packet(owner.modelKey,s.anchor));
  owner.accept(packet(owner.modelKey,withIds(s.anchor,60),2));
  const wrong=withIds(s.anchor,120);wrong[0].id=0;
  assert.throws(()=>owner.accept(packet(owner.modelKey,wrong,3)),/streaming-feature-lineage/);
  assert.throws(()=>owner.accept(packet(owner.modelKey,withIds(s.anchor,180),4)),/owner-retired/);
});
test('old anchors with retired IDs are skipped without joining them to unrelated fresh tracks',()=>{
  const b=createStreamingMonocularBootstrap(STREAM_CONFIG),s=scene();b.accept(packet(b.modelKey,s.anchor));
  b.accept(packet(b.modelKey,withIds(s.anchor,60),2));
  const r=b.accept(packet(b.modelKey,withIds(s.current,60),3));
  assert.equal(r.phase,'completed',r.reason);assert.equal(r.proposal.anchor.requestSequence,2);
  assert.equal(r.proposal.current.requestSequence,3);assert.ok(r.proposal.points.every(p=>p.id>=60));
});
test('invented raw capture time is fatal and never becomes a software ordinal clock',()=>{
  const {b,s}=stationary(1),p=packet(b.modelKey,s.current,2);p.rawCaptureTimestampNs='100000000';
  const r=b.accept(p);assert.equal(r.phase,'failed');assert.match(r.reason,/invented-capture/);
  assert.equal(b.accept(packet(b.modelKey,s.current,2)).phase,'failed');
});
for(const field of ['epoch','ownerEpoch','imageFrameId','processingImplementationSha256','pixelTransformId'])
  test(`a foreign current ${field} permanently fails without resetting the owner`,()=>{
    const {b,s}=stationary(1),p=packet(b.modelKey,s.current,2);p[field]='foreign';
    assert.equal(b.accept(p).phase,'failed');assert.equal(b.accept(packet(b.modelKey,s.current,2)).phase,'failed');
  });
test('prefix decisions are identical without future motion or completion affecting earlier outputs',()=>{
  const a=createStreamingMonocularBootstrap(STREAM_CONFIG),b=createStreamingMonocularBootstrap(STREAM_CONFIG),s=scene();const left=[],right=[];
  for(let n=1;n<=22;n++)left.push(a.accept(packet(a.modelKey,n<20?s.anchor:s.current,n)));
  for(let n=1;n<=28;n++){const r=b.accept(packet(b.modelKey,n<20?s.anchor:s.current,n));if(n<=22)right.push(r);}
  assert.deepEqual(left,right);
});
test('long empty input is finite without a fake time-based deadline or numeric geometry',()=>{
  const b=createStreamingMonocularBootstrap(STREAM_CONFIG);let r;
  for(let n=1;n<=4097;n++)r=b.accept(packet(b.modelKey,[],n));
  assert.equal(r.phase,'retired');assert.equal(r.reason,'streaming-frame-budget');assert.equal(r.acceptedRequests,4096);
  assert.equal(r.actualSolverCalls,0);assert.equal(r.proposal,null);assert.equal(r.sourceCurrent,null);
  for(let n=0;n<5000;n++)r=b.accept(null);
  assert.equal(r.receivedCalls,STREAMING_BOOTSTRAP_POLICY.maxReceivedCalls);assert.equal(r.phase,'retired');
});
test('all states keep metre up heading native-clock and consumed-map authority unqualified',()=>{
  const {b,s,result}=stationary(1),done=b.accept(packet(b.modelKey,s.current,2));
  for(const r of [result,done,b.snapshot(),b.accept(null)]) {
    for(const k of ['captureClock','rawCaptureTimestampNs','nativeFrameId','sourceCameraOrdinal','metricPose','positionM','metricScale','planeRegistration','physicalUp','walkingHeadingRad'])assert.equal(r[k],null);
    for(const k of ['actualSeedConsumptionVerified','visualMapReady','steadyTrackingQualified','calibrationQualified','nativeQualified','hardwareQualified'])assert.equal(r[k],false);
  }
});
test('reentrant raw metadata cannot publish an inner seed or commit the interrupted frame',()=>{
  const b=createStreamingMonocularBootstrap(STREAM_CONFIG),s=scene(),raw=packet(b.modelKey,s.anchor);let nested=null;
  const hostile=new Proxy(raw,{ownKeys(target){nested=b.accept(packet(b.modelKey,s.current));return Reflect.ownKeys(target);}});
  const r=b.accept(hostile);assert.equal(nested.phase,'failed');assert.equal(nested.proposal,null);
  assert.equal(r.phase,'failed');assert.equal(r.reason,'streaming-reentrant-input');
  assert.equal(r.acceptedRequests,0);assert.equal(r.actualSolverCalls,0);assert.equal(r.proposal,null);
});
test('closing during raw ownership reads prevents a later accepted current commit',()=>{
  const b=createStreamingMonocularBootstrap(STREAM_CONFIG),s=scene(),raw=packet(b.modelKey,s.anchor);
  const hostile=new Proxy(raw,{ownKeys(target){b.close();return Reflect.ownKeys(target);}});
  const r=b.accept(hostile);assert.equal(r.phase,'retired');assert.equal(r.reason,'explicit-close');
  assert.equal(r.acceptedRequests,0);assert.equal(r.sourceCurrent,null);assert.equal(r.proposal,null);
});
