import {test} from 'node:test';
import assert from 'node:assert/strict';
import {covarianceRankPreflight,COVARIANCE_RANK_PREFLIGHT} from './covariance-rank.mjs';
import {WORLD} from './fixtures.mjs';
const cloud=(z)=>Array.from({length:24},(_,i)=>[(i&1)?1:-1,(i&2)?1:-1,(i&4)?z:-z]);
function transformed(points,scale=1) {
  const c=Math.cos(.31),s=Math.sin(.31);
  return points.map(([x,y,z])=>[scale*(c*x+s*z)+3,scale*y-4,scale*(-s*x+c*z)+2]);
}
test('zero source map extent abstains before an undefined normalized determinant',()=>{
  const r=covarianceRankPreflight(Array.from({length:24},()=>[3,-4,2]));
  assert.equal(r.abstain,true);assert.equal(r.trace,0);assert.equal(r.normalizedDeterminant,null);
  assert.equal(r.exactRankQualified,false);
});
test('rotated and translated rank-one source geometry abstains before SVD',()=>{
  const r=covarianceRankPreflight(transformed(Array.from({length:24},(_,i)=>[i*.1,0,0])));
  assert.equal(r.abstain,true);assert.ok(Math.abs(r.normalizedDeterminant)<=r.normalizedDeterminantFloor);
});
test('rotated planar source geometry remains a geometric abstention',()=>{
  const r=covarianceRankPreflight(transformed(cloud(0)));
  assert.equal(r.abstain,true);assert.equal(r.exactRankQualified,false);
});
test('both sides of the declared machine-scale determinant boundary remain explicit',()=>{
  const below=covarianceRankPreflight(cloud(Math.sqrt(256*Number.EPSILON)));
  const above=covarianceRankPreflight(cloud(Math.sqrt(1024*Number.EPSILON)));
  assert.equal(below.abstain,true);assert.equal(above.abstain,false);
  assert.ok(below.normalizedDeterminant<=COVARIANCE_RANK_PREFLIGHT.normalizedDeterminantFloor);
  assert.ok(above.normalizedDeterminant>COVARIANCE_RANK_PREFLIGHT.normalizedDeterminantFloor);
  assert.equal(above.reason,'requires-unchanged-SVD-shape-gate');
});
test('existing shape-ratio boundary is many orders above preflight and is never promoted',()=>{
  for(const r of [.00099,.001,.00101]) {
    const q=covarianceRankPreflight(cloud(Math.sqrt(r)));
    assert.equal(q.abstain,false);assert.ok(q.normalizedDeterminant>r*r/27);
    assert.equal(q.reason,'requires-unchanged-SVD-shape-gate');assert.equal(q.exactRankQualified,false);
  }
});
test('valid nonplanar shape preflight is invariant under rotation translation and scale',()=>{
  const original=covarianceRankPreflight(WORLD);
  assert.equal(original.abstain,false);
  for(const scale of [.01,1,100]) {
    const r=covarianceRankPreflight(transformed(WORLD,scale));
    assert.equal(r.abstain,false);assert.ok(Math.abs(r.normalizedDeterminant-original.normalizedDeterminant)<1e-12);
  }
});
test('nonfinite and overflow geometry remain errors rather than geometric abstention',()=>{
  assert.throws(()=>covarianceRankPreflight([[0,0,0],[1,NaN,2]]));
  assert.throws(()=>covarianceRankPreflight([[1e308,0,0],[-1e308,0,0]]),/pnp-covariance-invalid/);
});
