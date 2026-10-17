/** MIT. Declared support experiment: authored truths and explicit adverse ambiguity. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveFixedMapPnP, PNP_POLICY, LOW_SUPPORT_EXPERIMENT } from './pnp.mjs';
import { solveFixedMapPnP as canonical, PNP_POLICY as original } from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-tracking-v2/pnp.mjs';
import { MODEL, pairs, truth, error, project } from './fixtures.mjs';
function correct(result,expected=truth()){assert.equal(result.accepted,true,result.reason);assert.ok(error(result.currentFromAnchor.R,expected.R)<.003);assert.ok(error(result.currentFromAnchor.t,expected.t)<.01);}
test('exact two-count policy declaration leaves every other numerical gate identical',()=>{
 const{protocol,minMatches,minInliers,...rest}=PNP_POLICY,{protocol:oldProtocol,minMatches:oldMatches,minInliers:oldInliers,...oldRest}=original;
 assert.deepEqual(rest,oldRest);assert.equal(minMatches,12);assert.equal(minInliers,12);assert.equal(oldMatches,24);assert.equal(oldInliers,24);assert.notEqual(protocol,oldProtocol);assert.equal(LOW_SUPPORT_EXPERIMENT.kernelSampleSize*LOW_SUPPORT_EXPERIMENT.declaredMultiplier,12);
});
test('independent12 nonplanar correspondences recover known pose while canonical24 abstains',()=>{const p=pairs(12);correct(solveFixedMapPnP(p,MODEL,2));const baseline=canonical(p,MODEL,2);assert.equal(baseline.accepted,false);assert.equal(baseline.reason,'pnp-insufficient-map-matches');});
test('independent24 known correspondences preserve exact canonical numerical output',()=>{const p=pairs(24);const result=solveFixedMapPnP(p,MODEL,2),baseline=canonical(p,MODEL,2);correct(result);assert.deepEqual(result,baseline);});
test('one outlier in12 cannot meet12-inlier minimum; six of24 can be robustly rejected',()=>{
 const p=pairs(12);p[0].image=[35,430];assert.equal(solveFixedMapPnP(p,MODEL,3).accepted,false);
 const q=pairs(24);for(let i=0;i<6;i++)q[i].image=[35+i*73,430-i*57];const result=solveFixedMapPnP(q,MODEL,7);correct(result);assert.ok(result.checks.inliers>=12&&result.checks.inliers<24);assert.equal(canonical(q,MODEL,7).accepted,false);
});
test('≥12 shuffled/random finite associations do not pass unchanged robust geometry',()=>{
 for(const n of[12,24]){const p=pairs(n);const wrong=p.map((x,i)=>({...x,image:[35+(i*137)%560,30+(i*199)%410]}));assert.equal(solveFixedMapPnP(wrong,MODEL,5).accepted,false);}
});
test('coherent planar and collinear maps still abstain before pose publication',()=>{
 assert.equal(solveFixedMapPnP(pairs(12,{planar:true}),MODEL,1).accepted,false);const p=pairs(12).map((x,i)=>({...x,world:[i*.1,0,5],image:project([i*.1,0,5],truth())}));assert.equal(solveFixedMapPnP(p,MODEL,1).accepted,false);
});
test('duplicateIDs, out-of-bounds and nonfinite inputs remain explicit contract failures',()=>{
 for(const mutate of[p=>{p[1].id=p[0].id;},p=>{p[0].world[0]=NaN;},p=>{p[0].image[0]=640;}]){const p=pairs(12);mutate(p);assert.throws(()=>solveFixedMapPnP(p,MODEL));}
});
test('coherent wrong repeated-constellation associations expose ambiguity at12 AND24',t=>{
 const results=[];for(const n of[12,24]){const p=pairs(n,{wrongConstellation:true}),a=solveFixedMapPnP(p,MODEL,2);assert.equal(a.accepted,true,a.reason);assert.ok(error(a.currentFromAnchor.t,truth().t)>.2);if(n===24)assert.equal(canonical(p,MODEL,2).accepted,true);
 const next=solveFixedMapPnP(pairs(n,{wrongConstellation:true,step:1}),MODEL,3);assert.equal(next.accepted,true,next.reason);assert.ok(error(next.currentFromAnchor.t,truth(1).t)>.2);assert.ok(error(next.currentFromAnchor.R,a.currentFromAnchor.R)<.001);results.push({support:n,wrongPoseAccepted:true,nextFrameWrongPoseAccepted:true,withinExisting10DegreeRotationStep:true});}
 t.diagnostic(JSON.stringify({case:'coherent-wrong-constellation',results,interpretation:'Geometry and next-frame rotation consistency do not prove semantic ID truth; not unique to12.'}));
});
