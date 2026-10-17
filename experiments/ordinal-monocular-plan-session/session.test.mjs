import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanTrackingSession } from './session.mjs';
import { STREAM_CONFIG, packet } from '../ordinal-monocular-streaming-bootstrap/fixtures.mjs';
import { scene } from '../ordinal-monocular-vo/fixtures.mjs';

const R = scene().R, I = [1,0,0,0,1,0,0,0,1];
const points = [];
for (let row = 0; row < 6; row++) for (let col = 0; col < 10; col++) {
  if (col === 4 || col === 5) continue;
  points.push([(col-4.5)*.45, (row-2.5)*.45, 4+((col*7+row*3)%11)*.32]);
}
const path = [[0,0,0],[.7,.04,.03],[.4,.04,.03],[.1,.24,.03],[-.2,.04,.03],[-.3,.1,.03]];
function features(index) {
  const rotation = index === 0 ? I : R, t = path[index];
  return points.map((X, id) => {
    const q = [0,1,2].map(i => rotation.slice(i*3,i*3+3).reduce((s,x,k) => s+x*X[k], t[i]));
    return { id, point: [400*q[0]/q[2]+320,410*q[1]/q[2]+240] };
  });
}
const page = index => ({ documentId: 'authored', assetId: 'sheet', pageIndex: 0,
  width: 1000, height: 1000, xPct: .5-path[index][0]*.1, yPct: .5-path[index][1]*.1 });
const read = (s, i) => s.accept(packet(s.modelKey, features(i), i+1));
const confirm = (s, row, i, extra = {}) => s.confirmHere({ confirmation: row.confirmation,
  fixEventId: `authored-fix-${i}`, page: page(i), ...extra });
function started() {
  const s = createPlanTrackingSession(STREAM_CONFIG);
  s.setPhysicalLevel('user-confirmed-L1'); read(s,0); read(s,1);
  return s;
}

test('actual internal bootstrap/PnP captures three fixes and projects only a future pose', () => {
  const s = started();
  for (let i = 2; i <= 4; i++) {
    const row = read(s,i);
    assert.equal(row.tracking.phase,'tracking',row.tracking.reason);
    assert.equal(row.projection,null);
    const fixed = confirm(s,row,i);
    assert.equal(fixed.anchorCount,i-1);
    assert.equal(fixed.fixedSource.requestId,row.tracking.sourceCurrent.requestId);
    assert.deepEqual(fixed.fixedSource.receipt,row.tracking.sourceCurrent.receipt);
    assert.equal(fixed.fixedSource.rawCaptureTimestampNs,null);
    assert.equal(fixed.fixedPoseRequestId,row.tracking.pose.effectiveRequestId);
    assert.equal(fixed.registrationStatus,i === 4 ? 'conditional-registration' : 'unknown',fixed.reason);
  }
  const future = read(s,5);
  assert.equal(future.projection.status,'conditional-projection',future.projection.reason);
  assert.ok(Math.abs(future.projection.point.xPct-page(5).xPct)<1e-6);
  assert.ok(Math.abs(future.projection.point.yPct-page(5).yPct)<1e-6);
  assert.equal(future.projection.physicalUp,null);
  assert.equal(future.sourceQualified,false);
  assert.equal(future.metricScale,null);
  assert.equal(s.snapshot().point,null);
});
test('prebootstrap, cloned, foreign and superseded tickets cannot capture a pose', () => {
  const s = started();
  assert.equal(confirm(s,{confirmation:null},2).actionStatus,'unknown');
  const a = read(s,2);
  assert.equal(confirm(s,{confirmation:structuredClone(a.confirmation)},2).actionStatus,'unknown');
  const foreign = started(), other = read(foreign,2);
  assert.equal(confirm(s,other,2).actionStatus,'unknown');
  read(s,3);
  assert.equal(confirm(s,a,2).actionReason,'stale-or-foreign-fix-ticket');
  assert.equal(s.snapshot().anchorCount,0);
});
test('one current pose and one event ID cannot count twice; caller positions are refused', () => {
  const s = started(), a = read(s,2);
  assert.equal(confirm(s,a,2,{position:[0,0,0]}).actionReason,'invalid-fix-event');
  assert.equal(confirm(s,a,2).anchorCount,1);
  assert.equal(confirm(s,a,3).actionStatus,'unknown');
  const b = read(s,3);
  assert.equal(confirm(s,b,3,{fixEventId:'authored-fix-2'}).actionReason,'duplicate-fix-event');
  assert.equal(s.snapshot().anchorCount,1);
});
test('a different browsed page cannot replace the physical page; physical level change withdraws it', () => {
  const s = started(), a = read(s,2); confirm(s,a,2);
  const b = read(s,3);
  assert.equal(confirm(s,b,3,{page:{...page(3),pageIndex:1}}).actionReason,'same-physical-page-required-not-adjacency');
  assert.equal(s.snapshot().anchorCount,1);
  s.setPhysicalLevel('user-confirmed-L2');
  assert.equal(s.snapshot().anchorCount,0);
  assert.equal(confirm(s,b,3).actionStatus,'unknown');
  assert.equal(s.snapshot().level.id,'user-confirmed-L2');
  s.setPhysicalLevel(null);
  const c = read(s,4);
  assert.equal(c.confirmation,null);
  assert.equal(confirm(s,c,4).actionStatus,'unknown');
});
test('loss clears fixes and no later input can revive tracking or its ticket', () => {
  const s = started(), a = read(s,2); confirm(s,a,2);
  const lost = s.accept(packet(s.modelKey,[],4));
  assert.equal(lost.tracking.phase,'lost'); assert.equal(lost.anchorCount,0);
  assert.equal(lost.confirmation,null);
  const later = s.accept(packet(s.modelKey,features(4),5));
  assert.equal(later.tracking.phase,'lost'); assert.equal(later.projection,null);
  assert.equal(confirm(s,a,3).actionStatus,'unknown');
});
test('three-fix budget and explicit reset cannot silently refit or reuse the current event', () => {
  const s = started();
  for(let i=2;i<=4;i++) confirm(s,read(s,i),i);
  const later = read(s,5);
  assert.equal(confirm(s,later,5).actionReason,'three-fix-budget-exhausted-reset-required');
  assert.equal(s.resetRegistration().registrationStatus,'unknown');
  assert.equal(confirm(s,later,5).actionReason,'stale-or-foreign-fix-ticket');
  assert.equal(s.snapshot().anchorCount,0);
  assert.equal(s.close().closed,true);
  assert.equal(read(s,5).tracking,null);
  assert.equal(s.snapshot().point,null);
});
test('accessor fix fields never execute and cannot manufacture confirmation authority', () => {
  const s = started(), a = read(s,2); let called=0;
  const input = {fixEventId:'evil',page:page(2)};
  Object.defineProperty(input,'confirmation',{enumerable:true,get(){called++;s.close();return a.confirmation;}});
  assert.equal(s.confirmHere(input).actionReason,'invalid-fix-event');
  assert.equal(called,0); assert.equal(s.snapshot().closed,false);
  assert.equal(confirm(s,a,2).anchorCount,1);
});
test('an unreadable thrown source error withdraws registered state without inspecting it', () => {
  const s = started();
  for(let i=2;i<=4;i++) confirm(s,read(s,i),i);
  assert.equal(s.snapshot().registrationStatus,'conditional-registration');
  const poison = new Error();
  Object.defineProperty(poison,'message',{get(){throw poison;}});
  const raw = new Proxy({}, {ownKeys(){throw poison;}});
  const failed = s.accept(raw);
  assert.equal(failed.closed,true);
  assert.equal(failed.reason,'session-source-or-tracker-exception');
  assert.equal(failed.registrationStatus,'unknown');
  assert.equal(failed.anchorCount,0);
  assert.equal(failed.tracking,null); assert.equal(failed.confirmation,null);
  assert.equal(read(s,5).tracking,null);
});
