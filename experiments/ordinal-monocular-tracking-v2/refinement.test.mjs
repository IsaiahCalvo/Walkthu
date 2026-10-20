// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {solveFixedMapPnP,PNP_POLICY} from './pnp.mjs';
import {CONFIG,geometryPairs,view} from './fixtures.mjs';

test('supported-initializer refinement is explicitly versioned',()=>{
  assert.equal(PNP_POLICY.protocol,'walkthu-ordinal-fixed-map-six-point-pnp/v4-supported-initializer-refinement');
});
test('full original cohort retains mismatches in its acceptance denominator',()=>{
  const pairs=geometryPairs();
  for(const outliers of [12,24]) {
    const mixed=pairs.map((p,i)=>({...p,image:i<outliers ? pairs[(i+5)%outliers].image : p.image}));
    const result=solveFixedMapPnP(mixed,CONFIG.model,7);
    assert.equal(result.accepted,outliers===12,result.reason);
    assert.equal(result.checks.allCohortScored,pairs.length);
    if(result.accepted) {
      assert.equal(result.checks.refinement.converged,true);
      assert.ok(result.checks.inliers/pairs.length>=PNP_POLICY.minInlierRatio);
      assert.ok(result.inlierIds.every(id=>id>=outliers));
    } else assert.equal(result.currentFromAnchor,undefined);
  }
});
test('the private unchanged numerical refiner explicitly abstains on a distant finite initialization',async t=>{
  // No product seam or fabricated refinement result. Expose the actual private
  // function only in an exact-source test module; imports alone become absolute.
  const url=new URL('./pnp.mjs',import.meta.url),source=readFileSync(url,'utf8');
  const replacements=[];
  let exposed=source.replace(/from '([^']+)'/g,(literal,specifier)=>{
    const after="from '"+new URL(specifier,url).href+"'";
    replacements.push([literal,after]);return after;
  });
  const suffix='\nexport {refine as testOnlyNumericalRefine};\n';
  exposed+=suffix;
  let restored=exposed.slice(0,-suffix.length);
  for(const [before,after] of replacements.reverse())restored=restored.replace(after,before);
  assert.equal(restored,source);
  const sourceSha256=createHash('sha256').update(source).digest('hex');
  const {testOnlyNumericalRefine}=await import('data:text/javascript;base64,'+Buffer.from(exposed).toString('base64'));
  // Fixed authored family declared before execution. Keep every outcome and
  // require actual nonconvergence; errors alone cannot satisfy this coverage.
  const initializations=[[0,0,20],[0,0,40],[3,-2,20],[6,-4,40]];
  const outcomes=initializations.map(t=>{
    try {
      const result=testOnlyNumericalRefine({R:[1,0,0,0,1,0,0,0,1],t},geometryPairs(),CONFIG.model.K);
      return {converged:result.converged,reason:result.reason??null,iterations:result.iterations};
    } catch(error) {return {error:error.message};}
  });
  t.diagnostic(JSON.stringify({sourceSha256,scope:'private-numerical-nonconvergence-not-public-branch-coverage',outcomes}));
  assert.ok(outcomes.some(r=>r.converged===false),'fixed authored family must actually exercise numerical nonconvergence');
  for(const r of outcomes.filter(r=>r.converged===false))assert.ok(['iteration-budget','no-decreasing-step','stalled-nonstationary-step'].includes(r.reason));
});
test('later authored calls cannot change earlier solver decisions or caller memory',()=>{
  const run=n=>Array.from({length:n},(_,i)=>{
    const input=geometryPairs(i+2),before=structuredClone(input);
    const result=solveFixedMapPnP(input,CONFIG.model,i+3);
    assert.deepEqual(input,before);return result;
  });
  assert.deepEqual(run(3),run(6).slice(0,3));
  const result=run(1)[0],expected=view().currentFromAnchor;
  assert.equal(result.accepted,true,result.reason);
  assert.ok(Math.hypot(...result.currentFromAnchor.t.map((v,i)=>v-expected.t[i]))<.02);
});

test('a refined initializer cannot authorize a pose when the full original cohort fails',()=>{
  const pairs=geometryPairs(),outliers=24;
  const mixed=pairs.map((p,i)=>({...p,image:i<outliers?pairs[(i+5)%outliers].image:p.image}));
  const result=solveFixedMapPnP(mixed,CONFIG.model,7);
  assert.ok(result.checks.initialInliers>=24);
  assert.ok(result.checks.initialInliers/pairs.length<PNP_POLICY.minInlierRatio);
  assert.equal(result.checks.refinement.converged,true);
  assert.equal(result.checks.allCohortScored,pairs.length);
  assert.ok(result.checks.inliers>=24 && result.checks.inliers/pairs.length<PNP_POLICY.minInlierRatio);
  assert.equal(result.accepted,false);
  assert.equal(result.reason,'pnp-current-support');
  assert.equal(result.currentFromAnchor,undefined);
});
