/** MIT. Authored geometry only; no image/trajectory/native runtime. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareThirdViewCandidates as prepare, checkThirdViewCandidates as check } from './third-view.mjs';
const I = [1,0,0,0,1,0,0,0,1];
const model = { width:160, height:120, K:[100,0,80,0,100,60,0,0,1] };
const scope = { epoch:'session-a', ownerEpoch:'owner-a', worldEpoch:'world-a', imageFrameId:'gray-a',
  pixelTransformId:'identity-pixels', processingImplementationSha256:'a'.repeat(64), modelKey:'owned-declared-model-key' };
const pair = { id:0, past:[80,60], current:[60,60] };
const pastPose = { R:I, t:[0,0,0] }, birthPose = { R:I, t:[-1,0,0] }, checkPose = { R:I, t:[-2,0,0] };
const birth = (pairs=[pair]) => ({ scope:structuredClone(scope), pastReadOrdinal:0, birthReadOrdinal:1,
  pairs:structuredClone(pairs), model:structuredClone(model), pastPose:structuredClone(pastPose), birthPose:structuredClone(birthPose) });
const later = (observations=[{ id:0, point:[40,60] }]) => ({ scope:structuredClone(scope), readOrdinal:2,
  model:structuredClone(model), worldToCamera:structuredClone(checkPose), observations:structuredClone(observations) });
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('root-issued birth geometry gains only later-view geometry support', () => {
  const p=prepare(birth()), r=check(p.ticket,later());
  assert.equal(p.candidates[0].state,'pending-independent-future-view');
  assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].state,'future-view-supported-candidate');
  r.candidates[0].positionInMapGauge.forEach((v,i)=>near(v,[0,0,5][i]));
  assert.deepEqual(r.candidates[0].birth,{pastReadOrdinal:0,birthReadOrdinal:1,featureId:0});
  assert.equal(r.candidates[0].birthGeometry,p.candidates[0]);
  for(const v of [p,r,r.candidates[0]]) {assert.equal(v.usableForPose,false);assert.equal(v.mapInsertionAuthorized,false);}
  assert.equal(r.sourceQualified,false);assert.equal(r.checkPoseIndependenceQualified,false);
});
test('birth and check chronology cannot reuse either birth observation', () => {
  assert.throws(()=>prepare({...birth(),pastReadOrdinal:1}));
  const p=prepare(birth());
  for(const ordinal of [0,1,-1,1000001])assert.throws(()=>check(p.ticket,{...later(),readOrdinal:ordinal}));
});
test('every owner/world/frame/processing/model scope field must match', () => {
  const p=prepare(birth());
  for(const name of Object.keys(scope)) {
    const c=later();c.scope[name]=name==='processingImplementationSha256'?'b'.repeat(64):'foreign';
    assert.throws(()=>check(p.ticket,c));
  }
});
test('same scope key cannot conceal a changed numeric camera', () => {
  const p=prepare(birth());const c=later();c.model.K[0]=101;
  assert.throws(()=>check(p.ticket,c),/numerical-model-conflict/);
});
test('out-of-plane world-to-camera rotation and translation have the correct direction', () => {
  const p=prepare(birth()),c=later();const a=Math.PI/6,co=Math.cos(a),si=Math.sin(a);
  c.worldToCamera={R:[co,0,si,0,1,0,-si,0,co],t:[-2*co,0,2*si]};
  c.observations=[{id:0,point:[100*(5*si-2*co)/(5*co+2*si)+80,60]}];
  const r=check(p.ticket,c);assert.equal(r.candidates[0].state,'future-view-supported-candidate');
  near(r.candidates[0].reprojectionPx,0);
});
test('positive depth is required at the check pose, including the near-depth boundary', () => {
  const p=prepare(birth());
  for(const z of [-10,-4.995]){
    const c=later();c.worldToCamera={R:I,t:[0,0,z]};const r=check(p.ticket,c);
    assert.equal(r.candidates[0].state,'rejected');assert.equal(r.candidates[0].reason,'nonpositive-or-near-depth');
  }
});
test('a greater-than-one-pixel check error is rejected', () => {
  const p=prepare(birth()),r=check(p.ticket,later([{id:0,point:[42,60]}]));
  assert.deepEqual(r.rejected,{'third-view-reprojection':1});assert.equal(r.compatible.length,0);
});
test('the exact binary64 one-pixel boundary remains inclusive', () => {
  const p=prepare(birth()),X=p.candidates[0].positionInMapGauge;
  const x=100*(X[0]-2)/X[2]+80,y=100*X[1]/X[2]+60;
  const r=check(p.ticket,later([{id:0,point:[x+1,y]}]));
  assert.equal(r.candidates[0].state,'future-view-supported-candidate');assert.equal(r.candidates[0].reprojectionPx,1);
});
test('missing model, known pose or observation packet stays unknown for all pending candidates', () => {
  const p=prepare(birth());
  for(const name of ['model','worldToCamera','observations']){
    const c=later();c[name]=null;const r=check(p.ticket,c);
    assert.equal(r.pendingCandidateCount,1);assert.equal(r.candidates[0].state,'unknown');assert.equal(r.compatible.length,0);
  }
});
test('missing pending IDs are unknown and all nonpending observations are counted', () => {
  const p=prepare(birth([pair,{id:1,past:[100,60],current:[80,60]}]));
  const r=check(p.ticket,later([{id:0,point:[40,60]},{id:999,point:[150,110]}]));
  assert.equal(r.suppliedObservations,2);assert.equal(r.unusedObservations,1);
  assert.equal(r.candidates.length,2);assert.equal(r.candidates[1].state,'unknown');
  assert.deepEqual(r.unknown,{'feature-not-observed':1});
});
test('duplicate IDs or pixels anywhere in complete current observations fail the whole call', () => {
  const p=prepare(birth());
  for(const observations of [[{id:0,point:[40,60]},{id:0,point:[41,60]}],
    [{id:0,point:[40,60]},{id:999,point:[40,60]}]])assert.throws(()=>check(p.ticket,later(observations)));
});
test('distinct birth pixels cannot create duplicate world points as independent support', () => {
  const values=[{id:0,past:[90,60.5],current:[70,59.5]},
    {id:1,past:[90,59.5],current:[70,60.5]}];
  assert.throws(()=>prepare(birth(values)),/duplicate-pending-world-point/);
});
test('forged, cloned or foreign tokens never seed caller positions', () => {
  const p=prepare(birth());
  for(const ticket of [{},structuredClone(p.ticket),{protocol:p.ticket.protocol,positionInMapGauge:[0,0,5]}]){
    assert.throws(()=>check(ticket,later()),/unissued-or-foreign-ticket/);
  }
  assert.throws(()=>prepare({...birth(),positionInMapGauge:[0,0,5]}));
});
test('mixed birth/check cohorts preserve all original denominators', () => {
  const p=prepare(birth([pair,{id:1,past:[100,60],current:[80,60]},
    {id:2,past:[110,60],current:[109.9,60]}]));
  const r=check(p.ticket,later([{id:0,point:[40,60]},{id:1,point:[62,60]}]));
  assert.equal(r.birthInputPairs,3);assert.equal(r.pendingCandidateCount,2);
  assert.equal(Object.values(r.birthRejected).reduce((a,b)=>a+b,0)+r.pendingCandidateCount,3);
  assert.equal(r.candidates.filter(v=>v.state==='future-view-supported-candidate').length,1);
  assert.equal(r.candidates.filter(v=>v.state==='rejected').length,1);
});
test('empty and exactly-eighty cohorts are bounded and completely accounted', () => {
  const empty=prepare(birth([])),er=check(empty.ticket,later([]));assert.equal(er.candidates.length,0);assert.equal(er.birthInputPairs,0);
  const pairs=Array.from({length:80},(_,id)=>({id,past:[50+id*.5,60],current:[30+id*.5,60]}));
  const p=prepare(birth(pairs)),r=check(p.ticket,later(pairs.map(v=>({id:v.id,point:[v.past[0]-40,60]}))));
  assert.equal(r.candidates.length,80);assert.equal(r.compatible.length,80);
  assert.throws(()=>check(p.ticket,later(Array.from({length:81},(_,id)=>({id,point:[id,1]})))));
});
test('reflected, nonorthogonal and nonfinite check poses fail rather than yield partial support', () => {
  const p=prepare(birth());
  for(const worldToCamera of [{R:[-1,0,0,0,1,0,0,0,1],t:[0,0,0]},
    {R:[2,0,0,0,1,0,0,0,1],t:[0,0,0]}, {R:I,t:[NaN,0,0]}, {R:I,t:[Infinity,0,0]}]){
    assert.throws(()=>check(p.ticket,{...later(),worldToCamera}));
  }
});
test('out-of-image predicted points and malformed current pixels cannot pass', () => {
  const p=prepare(birth()),c=later();c.worldToCamera={R:I,t:[-5,0,0]};c.observations=[{id:0,point:[0,60]}];
  assert.equal(check(p.ticket,c).candidates[0].reason,'projection-outside-image');
  for(const pixel of [[NaN,60],[-1,60],[160,60]])assert.throws(()=>check(p.ticket,later([{id:0,point:pixel}])));
});
test('no caller acceptance flag or accessor is evaluated as pose/source authority', () => {
  const p=prepare(birth());assert.throws(()=>check(p.ticket,{...later(),poseAccepted:true}));
  let ran=false;const observation={get id(){ran=true;return 0;},point:[40,60]};
  assert.throws(()=>check(p.ticket,{...later(),observations:[observation]}),/exact-data-fields/);assert.equal(ran,false);
});
test('snapshots own arrays, remain deeply frozen and pure repeats never count as new admission', () => {
  const b=birth(),original=structuredClone(b),p=prepare(b),c=later(),r=check(p.ticket,c);
  assert.deepEqual(b,original);b.pairs[0].past[0]=1;b.model.K[0]=42;b.scope.worldEpoch='foreign';c.observations[0].point[0]=1;
  assert.equal(p.candidates[0].observations.past[0],80);assert.equal(p.model.K[0],100);
  assert.equal(r.candidates[0].observation[0],40);
  assert.throws(()=>{r.candidates[0].positionInMapGauge[0]=99;},TypeError);
  assert.deepEqual(check(p.ticket,later()),r);
  assert.equal(r.mapInsertionAuthorized,false);
});
