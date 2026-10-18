// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {measureCandidate} from './observer.mjs';
const plan=JSON.parse(readFileSync(process.env.WALKTHU_AVAILABILITY_PLAN,'utf8'));
const old=await import(pathToFileURL(plan.originalPnP)),candidate=await import(pathToFileURL(plan.candidatePnP));
const {CONFIG,BASELINE_NORM,view,geometryPairs}=await import(pathToFileURL(plan.authoredFixtures));
const solve=(pairs,seed=1)=>measureCandidate(()=>candidate.solveFixedMapPnP(pairs,CONFIG.model,seed)).result;
const close=(a,b,t)=>a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<t));
test('clean analytic pose passes unchanged final refinement/support gates',()=>{
 const pairs=geometryPairs(),r=solve(pairs),expected=view().currentFromAnchor;
 assert.equal(old.solveFixedMapPnP(pairs,CONFIG.model).accepted,true);assert.equal(r.accepted,true,r.reason);
 close(r.currentFromAnchor.R,expected.R,.003);close(r.currentFromAnchor.t,expected.t,.01);
 assert.equal(r.checks.refinement.converged,true);assert.ok(r.checks.inliers>=24&&r.checks.inliers/60>=.7);
});
test('twelve original authored mismatches are rescored over the complete cohort',()=>{
 const p=geometryPairs(),mixed=p.map((v,i)=>({...v,image:i<12?p[(i+5)%12].image:v.image})),r=solve(mixed,7);
 assert.equal(r.accepted,true,r.reason);assert.equal(r.checks.allCohortScored,60);assert.ok(r.checks.inliers>=24&&r.checks.inliers<60);
});
test('planar and collinear maps remain rejected',()=>{
 for(const pairs of [geometryPairs().map(p=>({...p,world:[p.world[0],p.world[1],6]})),geometryPairs().map((p,i)=>({...p,world:[i*.1,0,6]}))])assert.equal(solve(pairs).accepted,false);
});
test('collapsed images and insufficient current match cohorts remain rejected',()=>{
 for(const pairs of [geometryPairs().map(p=>({...p,image:[320,240]})),geometryPairs().slice(0,23),[]])assert.equal(solve(pairs).accepted,false);
});
test('unrelated full-cohort matches remain rejected',()=>{
 assert.equal(solve(geometryPairs().map((p,i)=>({...p,image:[40+i*137%560,30+i*199%410]}))).accepted,false);
});
test('behind-camera correspondence does not become a valid positive-depth pose',()=>{
 const pairs=geometryPairs().map(p=>{const X=p.world.map(x=>x*BASELINE_NORM),z=X[2]-20;return{...p,image:[400*X[0]/z+320,410*X[1]/z+240]};});
 assert.equal(solve(pairs).accepted,false);
});
test('duplicate IDs, nonfinite map points and out-of-raster points still fail contracts',()=>{
 for(const mutate of [p=>{p[1].id=p[0].id;},p=>{p[0].world[0]=NaN;},p=>{p[0].image[0]=640;}]){const p=geometryPairs();mutate(p);assert.throws(()=>solve(p));}
});
test('short and extended ordered candidate runs preserve exact causal prefixes',()=>{
 const run=n=>Array.from({length:n},(_,i)=>solve(geometryPairs(2+i),3+i));
 assert.deepEqual(run(3),run(6).slice(0,3));
});
