import assert from 'node:assert/strict';
import test from 'node:test';
import { LEGACY_STREAMING_RESOURCES as legacy, ownStreamingResourcePolicy } from './resource-policy.mjs';
import { createStreamingFrameOwner } from './frame-owner.mjs';
import { createStreamingMonocularBootstrap, STREAMING_BOOTSTRAP_POLICY } from './bootstrap.mjs';
import { createStreamingCameraTracker } from '../ordinal-monocular-streaming-tracking/tracker.mjs';
import { createPlanTrackingSession } from '../ordinal-monocular-plan-session/session.mjs';
import { STREAM_CONFIG, packet, scene } from './fixtures.mjs';
const profile = (accepted, fixes = Math.min(accepted, 4096)) => ({ ...legacy,
  maxAcceptedFrames: accepted, maxReceivedCalls: accepted * 2, maxSuccessfulFixEvents: fixes });
const I = [1,0,0,0,1,0,0,0,1], R = scene().R;
const world = [];
for (let row=0; row<6; row++) for (let col=0; col<10; col++) {
  if (col===4 || col===5) continue;
  world.push([(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32]);
}
function features(index) {
  const rotation=index===0?I:R, t=index===0?[0,0,0]:[.7-(index-1)*.15,.04,.03];
  return world.map((X,id)=>{const q=[0,1,2].map(i=>rotation.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*X[k],t[i]));
    return {id,point:[400*q[0]/q[2]+320,410*q[1]/q[2]+240]};});
}
const read = (s,i,values=features(i)) => s.accept(packet(s.modelKey,values,i+1));
const page = {documentId:'authored',assetId:'sheet',pageIndex:0,width:1000,height:1000,xPct:.5,yPct:.5};
const fix = (s,row,id) => s.confirmHere({confirmation:row.confirmation,fixEventId:id,page});
function withoutResourceDiagnostic(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(withoutResourceDiagnostic);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !(key==='maxFrames' && value.policy==='walkthu-bounded-monotonic-feature-lineage/v1'))
    .map(([key,child])=>[key,withoutResourceDiagnostic(child)]));
}

test('default resource policy is legacy, independently owned and immutable',()=>{
  const raw=profile(8), owned=ownStreamingResourcePolicy(raw);
  assert.deepEqual(ownStreamingResourcePolicy(),legacy);assert.ok(Object.isFrozen(owned));
  raw.maxAcceptedFrames=800;assert.equal(owned.maxAcceptedFrames,8);
  assert.deepEqual(legacy,{protocol:'walkthu-streaming-resource-policy/v1',maxAcceptedFrames:4096,maxReceivedCalls:8192,maxSuccessfulFixEvents:4096});
});
test('invalid policy records and bounds fail before every public constructor',()=>{
  const accessor={...profile(3)};let called=0;
  Object.defineProperty(accessor,'maxAcceptedFrames',{enumerable:true,get(){called++;return 3;}});
  const invalid=[null,[],{},accessor,{...legacy,extra:1},{...legacy,[Symbol('hidden')]:1},
    {...legacy,protocol:'foreign'},{...legacy,maxAcceptedFrames:1000001},{...legacy,maxAcceptedFrames:0},
    {...legacy,maxAcceptedFrames:2.5},{...legacy,maxReceivedCalls:4095},{...legacy,maxReceivedCalls:2000001},
    {...legacy,maxSuccessfulFixEvents:0},{...legacy,maxSuccessfulFixEvents:4097},{...profile(2),maxSuccessfulFixEvents:3}];
  for(const value of invalid) for(const create of [createStreamingFrameOwner,createStreamingMonocularBootstrap,createStreamingCameraTracker,createPlanTrackingSession])
    assert.throws(()=>create(STREAM_CONFIG,value));
  assert.equal(called,0);
});
test('nested owner limits are exact and cannot be changed through caller memory',()=>{
  const resources=profile(3), owner=createStreamingFrameOwner(STREAM_CONFIG,resources);
  resources.maxAcceptedFrames=1000;
  for(let i=0;i<3;i++)owner.accept(packet(owner.modelKey,[],i+1));
  assert.equal(owner.snapshot().featureLineage.maxFrames,3);
  assert.throws(()=>owner.accept(packet(owner.modelKey,[],4)),/streaming-owner-frame-budget/);
  for(const create of [createStreamingMonocularBootstrap,createStreamingCameraTracker]) {
    const raw=profile(3), current=create(STREAM_CONFIG,raw);
    raw.maxAcceptedFrames=1000;raw.maxReceivedCalls=2000;
    for(let i=0;i<3;i++)read(current,i,[]);
    const end=read(current,3,[]);assert.equal(end.phase,'retired');assert.equal(end.acceptedRequests,3);
    assert.equal(end.consumed.featureLineage.maxFrames,3);
  }
});
test('legacy and longer profiles have identical causal geometry and source prefixes',()=>{
  const omitted=createPlanTrackingSession(STREAM_CONFIG), explicit=createPlanTrackingSession(STREAM_CONFIG,legacy), longer=createPlanTrackingSession(STREAM_CONFIG,profile(5000));
  for(const s of [omitted,explicit,longer])s.setPhysicalLevel('L1');
  for(let i=0;i<6;i++) {
    const rows=[omitted,explicit,longer].map(s=>read(s,i));
    // Confirmation objects are independent opaque identities but share the same empty protocol record.
    assert.deepEqual(rows[0],rows[1]);assert.deepEqual(withoutResourceDiagnostic(rows[0]),withoutResourceDiagnostic(rows[2]));
    if(i===2) {const fixes=[omitted,explicit,longer].map((s,j)=>fix(s,rows[j],'same-prefix-fix'));
      assert.deepEqual(fixes[0],fixes[1]);assert.deepEqual(fixes[0],fixes[2]);}
  }
});
test('longer owner admits beyond4096 while preserving bounded lineage and terminal invalidation',()=>{
  for(const fault of ['retired-id','receipt','ordinal','context']) {
    const o=createStreamingFrameOwner(STREAM_CONFIG,profile(5000));
    for(let i=0;i<4097;i++)o.accept(packet(o.modelKey,[{id:1,point:[100,100]}],i+1));
    assert.equal(o.snapshot().acceptedRequests,4097);assert.equal(o.snapshot().featureLineage.aliveCount,1);
    let next=4098;
    if(fault==='retired-id') {o.accept(packet(o.modelKey,[],next++));}
    const bad=packet(o.modelKey,[{id:1,point:[100,100]}],next);
    if(fault==='receipt')bad.receipt.beforeMs=bad.receipt.afterMs=0;
    if(fault==='ordinal')bad.readOrdinal=bad.readOrdinal-1;
    if(fault==='context')bad.epoch='foreign';
    assert.throws(()=>o.accept(bad));assert.equal(o.snapshot().retired,true);
    assert.throws(()=>o.accept(packet(o.modelKey,[],next+1)),/ordinal-owner-retired/);
  }
});
test('all nested bootstrap owners accept a long empty prefix then genuine geometry',()=>{
  const tracker=createStreamingCameraTracker(STREAM_CONFIG,profile(5000));let result;
  for(let i=0;i<4097;i++)result=read(tracker,i,[]);
  assert.equal(result.phase,'waiting');assert.equal(result.acceptedRequests,4097);assert.equal(result.actualPnPCalls,0);
  result=tracker.accept(packet(tracker.modelKey,features(0),4098));assert.equal(result.phase,'waiting');
  result=tracker.accept(packet(tracker.modelKey,features(1),4099));assert.equal(result.phase,'provisional-seed',result.reason);
  result=tracker.accept(packet(tracker.modelKey,features(2),4100));assert.equal(result.phase,'tracking',result.reason);
  assert.equal(result.actualPnPCalls,1);assert.equal(result.pose.effectiveReadOrdinal,4099);
  assert.equal(STREAMING_BOOTSTRAP_POLICY.anchorWindowAcceptedFrames,64);
  assert.equal(STREAMING_BOOTSTRAP_POLICY.maxRetainedFrames,64);assert.equal(STREAMING_BOOTSTRAP_POLICY.maxSolverCalls,4095);
  assert.equal(STREAMING_BOOTSTRAP_POLICY.maxSolverCallsPerCurrent,1);
});
test('successful fix capacity survives reset and level change without replay eviction',()=>{
  const s=createPlanTrackingSession(STREAM_CONFIG,profile(20,2));s.setPhysicalLevel('L1');read(s,0);read(s,1);
  assert.equal(fix(s,read(s,2),'A').actionStatus,'fix-captured');s.resetRegistration();
  assert.equal(fix(s,read(s,3),'B').actionStatus,'fix-captured');s.setPhysicalLevel('L2');
  const current=read(s,4);assert.equal(fix(s,current,'A').actionReason,'duplicate-fix-event');
  assert.equal(fix(s,current,'C').actionReason,'fix-event-capacity-exhausted');assert.equal(s.snapshot().anchorCount,0);
  s.resetRegistration();assert.equal(fix(s,read(s,5),'B').actionReason,'duplicate-fix-event');
});


test('legacy frame owner accepts exactly4096 before the unchanged terminal lifetime boundary',()=>{
  const owner=createStreamingFrameOwner(STREAM_CONFIG);
  for(let i=0;i<4096;i++)owner.accept(packet(owner.modelKey,[],i+1));
  assert.equal(owner.snapshot().acceptedRequests,4096);assert.equal(owner.snapshot().featureLineage.maxFrames,4096);
  assert.throws(()=>owner.accept(packet(owner.modelKey,[],4097)),/streaming-owner-frame-budget/);
  assert.equal(owner.snapshot().acceptedRequests,4096);assert.equal(owner.snapshot().retired,true);
});
test('configured received-call ceiling stops at its exact boundary before another source read',()=>{
  for(const [create,reason] of [[createStreamingMonocularBootstrap,'streaming-call-budget'],[createStreamingCameraTracker,'streaming-tracker-call-budget']]) {
    const raw={...profile(3),maxReceivedCalls:3}, current=create(STREAM_CONFIG,raw);
    raw.maxReceivedCalls=300;
    for(let i=0;i<3;i++) {const row=read(current,i,[]);assert.equal(row.receivedCalls,i+1);assert.equal(row.acceptedRequests,i+1);}
    const end=read(current,3,[]);assert.equal(end.phase,'retired');assert.equal(end.reason,reason);
    assert.equal(end.receivedCalls,3);assert.equal(end.acceptedRequests,3);assert.equal(end.sourceCurrent,null);
    assert.equal(read(current,4,[]).receivedCalls,3);
  }
});
