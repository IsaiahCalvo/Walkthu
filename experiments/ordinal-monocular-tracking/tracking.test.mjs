import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFixedMapOrdinalTracker} from './tracker.mjs';
import {solveFixedMapPnP} from './pnp.mjs';
import {svd12} from './linalg12.mjs';
import {CONFIG,BASELINE_NORM,view,packet,geometryPairs} from './fixtures.mjs';
const close=(actual,expected,tolerance)=>actual.forEach((x,i)=>assert.ok(Math.abs(x-expected[i])<tolerance,`${i}: ${x} vs ${expected[i]}`));
function seeded() {
  const t=createFixedMapOrdinalTracker(CONFIG);
  assert.equal(t.accept(packet(t.modelKey,0)).pose,null);
  const s=t.accept(packet(t.modelKey,1));assert.equal(s.phase,'provisional-seed',s.reason);assert.equal(s.pose,null);
  return t;
}
test('actual retained SVD supports the new12-column design without native math',()=>{
  const f=svd12(Array.from({length:144},(_,i)=>Math.floor(i/12)===i%12 ? 12-i%12 : 0),12,12);
  close(f.s,Array.from({length:12},(_,i)=>12-i),1e-8);
});
test('six-point DLT/full-cohort/refinement recovers actual analytic camera pose',()=>{
  const result=solveFixedMapPnP(geometryPairs(),CONFIG.model),expected=view().currentFromAnchor;
  assert.equal(result.accepted,true,result.reason);close(result.currentFromAnchor.R,expected.R,.003);close(result.currentFromAnchor.t,expected.t,.01);
  assert.ok(result.checks.inliers>=24);assert.equal(result.checks.allCohortScored,60);assert.equal(result.checks.refinement.converged,true);
});
test('twelve genuine mismatches are rejected while fixed-map pose is retained',()=>{
  const pairs=geometryPairs(),mixed=pairs.map((p,i)=>({...p,image:i<12 ? pairs[(i+5)%12].image : p.image}));
  const result=solveFixedMapPnP(mixed,CONFIG.model,7);assert.equal(result.accepted,true,result.reason);
  assert.ok(result.checks.inliers>=24&&result.checks.inliers<60);close(result.currentFromAnchor.t,view().currentFromAnchor.t,.02);
});
test('planar fixed map is not mistaken for conditioned six-point DLT',()=>{
  const pairs=geometryPairs().map(p=>({...p,world:[p.world[0],p.world[1],6]}));
  assert.equal(solveFixedMapPnP(pairs,CONFIG.model).accepted,false);
});
test('collinear map and collapsed image support cannot authorize pose',()=>{
  for(const pairs of [geometryPairs().map((p,i)=>({...p,world:[i*.1,0,6]})),geometryPairs().map(p=>({...p,image:[320,240]}))])
    assert.equal(solveFixedMapPnP(pairs,CONFIG.model).accepted,false);
});
test('unrelated finite correspondences cannot become fixed-map motion',()=>{
  const pairs=geometryPairs().map((p,i)=>({...p,image:[40+i*137%560,30+i*199%410]}));
  assert.equal(solveFixedMapPnP(pairs,CONFIG.model).accepted,false);
});
test('behind-camera projection cannot pass by choosing an arbitrary projective sign',()=>{
  const pairs=geometryPairs().map(p=>{
    const X=p.world.map(x=>x*BASELINE_NORM),z=X[2]-20;
    return {...p,image:[400*X[0]/z+320,410*X[1]/z+240]};
  });
  assert.equal(solveFixedMapPnP(pairs,CONFIG.model).accepted,false);
});
test('duplicate map IDs, nonfinite3D and out-of-raster points are explicit contract failures',()=>{
  for(const mutate of [p=>{p[1].id=p[0].id;},p=>{p[0].world[0]=NaN;},p=>{p[0].image[0]=640;}]) {
    const p=geometryPairs();mutate(p);assert.throws(()=>solveFixedMapPnP(p,CONFIG.model));
  }
});
test('identical past/current pairs have identical deterministic decisions',()=>{
  const p=geometryPairs();assert.deepEqual(solveFixedMapPnP(p,CONFIG.model,3),solveFixedMapPnP(p,CONFIG.model,3));
});
test('one internal seed is consumed before the THIRD actual owned frame produces pose',()=>{
  const t=seeded(),r=t.accept(packet(t.modelKey,2));assert.equal(r.phase,'tracking',r.reason);
  assert.equal(r.actualPnPCalls,1);assert.equal(r.successfulPnPFrames,1);assert.equal(r.pose.effectiveReadOrdinal,2);
  close(r.pose.currentFromAnchor.R,view(2).R,.005);close(r.pose.currentFromAnchor.t,view(2).currentFromAnchor.t,.02);
  assert.equal(r.landmarks,r.seed.landmarks);assert.equal(t.snapshot().pose,null);
  assert.equal(t.snapshot().sourceCurrent,null);assert.equal(t.snapshot().lastConsumedSource.readOrdinal,2);
});
test('thirty-two chronological analytic frames retain correct current fixed-map geometry',()=>{
  const t=seeded(),n=t.snapshot().landmarks;
  for(let i=2;i<32;i++) {
    const r=t.accept(packet(t.modelKey,i));assert.equal(r.phase,'tracking',`${i}:${r.reason}`);
    close(r.pose.currentFromAnchor.R,view(i).R,.006);close(r.pose.currentFromAnchor.t,view(i).currentFromAnchor.t,.025);
    assert.equal(r.pose.effectiveReadOrdinal,i);assert.equal(r.landmarks,n);assert.equal(r.mapExtended,false);
  }
  assert.equal(t.snapshot().successfulPnPFrames,30);
});
test('pure rotation is valid PnP with an existing genuine map, never bootstrap-only translation',()=>{
  const t=seeded(),r=t.accept(packet(t.modelKey,2,{rotateInPlace:true})),expected=view(2,{rotateInPlace:true}).currentFromAnchor;
  assert.equal(r.phase,'tracking',r.reason);close(r.pose.currentFromAnchor.R,expected.R,.005);close(r.pose.currentFromAnchor.t,expected.t,.02);
});
test('the public constructor has no verified/arbitrary seed injection seam',()=>{
  assert.throws(()=>createFixedMapOrdinalTracker({...CONFIG,verifiedSeed:{verified:true}}),/exact-data-fields/);
});
test('seed/frame caller memory is owned before later mutations and awaits',()=>{
  const t=createFixedMapOrdinalTracker(CONFIG),first=packet(t.modelKey,0);t.accept(first);
  first.features[0].point[0]=0;first.features[0].id=99;
  assert.equal(t.accept(packet(t.modelKey,1)).phase,'provisional-seed');
  assert.equal(t.accept(packet(t.modelKey,2)).phase,'tracking');
});
test('unknown map IDs cause sticky loss and restored old IDs cannot reseed',()=>{
  const t=seeded(),p=packet(t.modelKey,2);for(const f of p.features)f.id+=1000;
  const loss=t.accept(p);assert.equal(loss.phase,'lost');assert.equal(loss.pose,null);
  const restored=t.accept(packet(t.modelKey,3));assert.equal(restored.phase,'lost');assert.equal(restored.pose,null);assert.equal(restored.actualPnPCalls,1);
});
test('missing geometry is an explicit lost current frame, never last-pose replay',()=>{
  const t=seeded(),p=packet(t.modelKey,2);p.features=[];
  const r=t.accept(p);assert.equal(r.phase,'lost');assert.equal(r.pose,null);assert.equal(r.consumed.lastReadOrdinal,2);
  assert.equal(t.accept(packet(t.modelKey,3)).pose,null);
});
for(const field of ['ownerEpoch','modelKey','imageFrameId','processingImplementationSha256','pixelTransformId'])
  test(`foreign ${field} permanently fails the whole lifetime`,()=>{
    const t=seeded(),p=packet(t.modelKey,2);p[field]='foreign';
    assert.equal(t.accept(p).phase,'failed');assert.equal(t.accept(packet(t.modelKey,2)).pose,null);
  });
test('read/request replay and retired feature resurrection cannot continue tracking',()=>{
  const t=seeded(),p=packet(t.modelKey,2);assert.equal(t.accept(p).phase,'tracking');
  assert.equal(t.accept(p).phase,'failed');assert.equal(t.accept(packet(t.modelKey,3)).pose,null);
});
test('a lost ID cannot resurrect while other fixed-map support remains valid',()=>{
  const t=seeded(),p=packet(t.modelKey,2);p.features=p.features.filter(f=>f.id!==0);
  assert.equal(t.accept(p).phase,'tracking');
  const restored=t.accept(packet(t.modelKey,3));assert.equal(restored.phase,'failed');assert.equal(restored.pose,null);
  assert.match(restored.reason,/retired-feature-id-reused/);
});
test('a shorter source prefix and longer run have exactly the same prefix decisions',()=>{
  const a=createFixedMapOrdinalTracker(CONFIG),b=createFixedMapOrdinalTracker(CONFIG),left=[],right=[];
  for(let i=0;i<5;i++)left.push(a.accept(packet(a.modelKey,i)));
  for(let i=0;i<8;i++){const r=b.accept(packet(b.modelKey,i));if(i<5)right.push(r);}
  assert.deepEqual(left,right);
});
test('close never reemits a held pose or claims engine/process disposal',()=>{
  const t=seeded();assert.equal(t.accept(packet(t.modelKey,2)).phase,'tracking');t.close();
  assert.equal(t.snapshot().pose,null);assert.equal(t.accept(packet(t.modelKey,3)).phase,'retired');
  assert.equal(t.snapshot().sourceCurrent,null);assert.equal(t.accept(packet(t.modelKey,4)).sourceCurrent,null);
});
test('every state keeps metre/up/heading/clock/native and steady-tracking authority unknown',()=>{
  const t=createFixedMapOrdinalTracker(CONFIG),states=[];for(let i=0;i<3;i++)states.push(t.accept(packet(t.modelKey,i)));
  t.close();states.push(t.snapshot());
  for(const r of states) {
    for(const k of ['captureClock','rawCaptureTimestampNs','nativeFrameId','metricPose','positionM','physicalUp','walkingHeadingRad','metricScale','planeRegistration'])assert.equal(r[k],null);
    assert.equal(r.calibrationQualified,false);assert.equal(r.hardwareQualified,false);assert.equal(r.nativeQualified,false);assert.equal(r.steadyTrackingQualified,false);
    if(r.pose)assert.equal(r.pose.scale,'unit-baseline-gauge-not-metres');
  }
});
test('empty prebootstrap attempts and repeated calls remain bounded without fabricated time',()=>{
  const t=createFixedMapOrdinalTracker(CONFIG);let r;
  for(let i=0;i<1030;i++){const p=packet(t.modelKey,i);p.features=[];r=t.accept(p);}
  assert.equal(r.phase,'retired');assert.ok(r.receivedCalls<=1024);assert.ok(r.acceptedRequests<=17);assert.equal(r.pose,null);
});
