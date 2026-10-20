import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFixedMapOrdinalTracker} from '../ordinal-monocular-tracking-v2/tracker.mjs';
import {solveFixedMapPnP} from './pnp.mjs';
import {svd12} from '../ordinal-monocular-tracking-v2/linalg12.mjs';
import {CONFIG,BASELINE_NORM,view,packet,geometryPairs} from '../ordinal-monocular-tracking-v2/fixtures.mjs';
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
