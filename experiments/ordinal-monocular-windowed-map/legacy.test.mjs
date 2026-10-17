import assert from 'node:assert/strict';
import test from 'node:test';
import { createWindowedCameraTracker as createStreamingCameraTracker } from './backend/ordinal-monocular-streaming-tracking/tracker.mjs';
import { STREAM_CONFIG, packet } from '../ordinal-monocular-streaming-bootstrap/fixtures.mjs';
import { scene } from '../ordinal-monocular-vo/fixtures.mjs';

const base = scene();
const world = [];
for (let row = 0; row < 6; row++) for (let col = 0; col < 10; col++) {
  if (col === 4 || col === 5) continue;
  world.push({ id: row*10+col, X: [(col-4.5)*.45, (row-2.5)*.45, 4+((col*7+row*3)%11)*.32] });
}
const fresh = [];
for (let row = 0; row < 4; row++) for (let col = 0; col < 8; col++) {
  fresh.push({ id: 100+row*8+col, X: [(col-3.5)*.55+.03, (row-1.5)*.7+.02, 4.13+((col*7+row*3)%11)*.32] });
}
function project(points, R, t) {
  return points.map(({ id, X }) => {
    const q = [0,1,2].map(i => R.slice(i*3,i*3+3).reduce((s,x,k) => s+x*X[k], t[i]));
    return { id, point: [400*q[0]/q[2]+320,410*q[1]/q[2]+240] };
  });
}
const I = [1,0,0,0,1,0,0,0,1];
function features(index) {
  if (index === 0) return project(world, I, [0,0,0]);
  const t = [.7-(index-1)*.3,.04,.03];
  return project(index === 1 ? world : index < 5 ? [...world,...fresh] : fresh, base.R, t);
}
function walk(length = 6) {
  const owner = createStreamingCameraTracker(STREAM_CONFIG), rows = [];
  for (let i = 0; i < length; i++) rows.push(owner.accept(packet(owner.modelKey, features(i), i+1)));
  return { owner, rows };
}

test('real bootstrap and PnP replace every original landmark only after a third view', () => {
  const { rows } = walk();
  assert.equal(rows[0].phase, 'waiting');
  assert.equal(rows[1].phase, 'provisional-seed'); assert.equal(rows[1].pose, null);
  for (const row of rows.slice(2)) assert.equal(row.phase, 'tracking', row.reason);
  assert.equal(rows[1].seed.landmarks, 48);
  assert.equal(rows[2].mapMaintenance.createdPending, 0);
  assert.equal(rows[3].mapMaintenance.createdPending, 32);
  assert.equal(rows[3].mapMaintenance.inserted, 0);
  assert.equal(rows[4].counts.mappedMatches, 48);
  assert.equal(rows[4].counts.unmappedFeatures, 32);
  assert.equal(rows[4].mapMaintenance.checkedPending, 32);
  assert.equal(rows[4].mapMaintenance.inserted, 32);
  assert.equal(rows[4].landmarks, 80);
  assert.equal(rows[5].counts.prePoseLandmarkDenominator, 80);
  assert.equal(rows[5].counts.mappedMatches, 32);
  assert.equal(rows[5].landmarks, 32); assert.equal(rows[5].prunedAbsentLandmarks, 48);
  assert.equal(rows[5].successfulPnPFrames, 4);
  assert.equal(rows[5].mapMaintenance.insertionAfterCurrentPnP, true);
  assert.equal(rows[5].pose.effectiveReadOrdinal, 5);
});
test('a fresh shorter invocation matches every causal prefix output', () => {
  const full = walk(), prefix = walk(5);
  assert.deepEqual(full.rows.slice(0,5), prefix.rows);
});
test('two-view false matches cannot enter the map when the later view contradicts them', () => {
  const owner = createStreamingCameraTracker(STREAM_CONFIG), rows = [];
  for (let i = 0; i < 5; i++) {
    const values = features(i).map(p => i === 3 && p.id >= 100 ? { ...p, point: [p.point[0]+5,p.point[1]] } : p);
    rows.push(owner.accept(packet(owner.modelKey,values,i+1)));
  }
  for (const row of rows.slice(2)) assert.equal(row.phase,'tracking',row.reason);
  assert.equal(rows[3].mapMaintenance.createdPending,32);
  assert.equal(rows[4].counts.mappedMatches,48);
  assert.equal(rows[4].mapMaintenance.checkedPending,32);
  assert.equal(rows[4].mapMaintenance.inserted,0);
  assert.equal(rows[4].mapMaintenance.rejected['third-view-reprojection'],32);
  assert.equal(rows[4].landmarks,48);
});
test('long featureless prefix keeps original identities and uncertainty', () => {
  const owner = createStreamingCameraTracker(STREAM_CONFIG);
  let row;
  for (let i = 0; i < 32; i++) row = owner.accept(packet(owner.modelKey, [], i+1));
  assert.equal(row.phase, 'waiting'); assert.equal(row.acceptedRequests, 32);
  assert.equal(row.sourceCurrent.readOrdinal, 31);
  assert.equal(row.sourceCurrent.requestId, `${STREAM_CONFIG.ownerEpoch}:request:32`);
  assert.equal(row.actualPnPCalls, 0); assert.equal(row.seed, null); assert.equal(row.pose, null);
  assert.equal(row.captureClock, null); assert.equal(row.nativeFrameId, null);
});
test('missing map observations lose tracking and cannot automatically restart a world', () => {
  const owner = createStreamingCameraTracker(STREAM_CONFIG);
  owner.accept(packet(owner.modelKey, features(0), 1));
  owner.accept(packet(owner.modelKey, features(1), 2));
  const lost = owner.accept(packet(owner.modelKey, [], 3));
  assert.equal(lost.phase, 'lost'); assert.equal(lost.pose, null);
  const later = owner.accept(packet(owner.modelKey, features(0), 4));
  assert.equal(later.phase, 'lost'); assert.equal(later.sourceCurrent, null);
  assert.equal(later.acceptedRequests, 3); assert.deepEqual(later.seed, lost.seed);
});
test('retired seed IDs cannot reappear after a successful complete map handoff', () => {
  const { owner } = walk();
  const result = owner.accept(packet(owner.modelKey, [...features(6),project(world,base.R,[-.8,.04,.03])[0]],7));
  assert.equal(result.phase, 'failed'); assert.equal(result.pose, null);
  assert.equal(result.sourceCurrent, null); assert.equal(result.acceptedRequests, 6);
});
test('no snapshot or close can repeat a current pose', () => {
  const { owner, rows } = walk(3);
  assert.equal(rows[2].phase, 'tracking'); assert.ok(rows[2].pose);
  const snapshot = owner.snapshot();
  assert.equal(snapshot.pose, null); assert.equal(snapshot.sourceCurrent, null);
  assert.equal(snapshot.lastConsumedSource.readOrdinal, 2);
  assert.equal(owner.close().phase, 'retired');
  assert.equal(owner.accept(packet(owner.modelKey,features(3),4)).pose, null);
});
test('input traps cannot reenter or close then publish a seed', () => {
  for (const action of ['reenter','close']) {
    const owner = createStreamingCameraTracker(STREAM_CONFIG);
    const raw = packet(owner.modelKey,features(0),1);
    let invoked = false;
    const proxy = new Proxy(raw, { ownKeys(target) {
      if (!invoked) { invoked = true; if (action === 'close') owner.close(); else owner.accept(raw); }
      return Reflect.ownKeys(target);
    } });
    const result = owner.accept(proxy);
    assert.equal(result.pose, null); assert.equal(result.sourceCurrent, null);
    assert.equal(result.acceptedRequests, 0); assert.equal(result.seed, null);
    assert.equal(result.phase, action === 'close' ? 'retired' : 'failed');
  }
});
test('camera geometry never becomes metres, physical up or walking direction', () => {
  const { rows } = walk(3), current = rows[2];
  assert.equal(current.phase, 'tracking');
  for (const name of ['positionM','metricScale','planeRegistration','physicalUp','walkingHeadingRad','captureClock','nativeFrameId']) assert.equal(current[name], null);
  for (const name of ['hardwareQualified','nativeQualified','calibrationQualified','steadyTrackingQualified']) assert.equal(current[name], false);
  assert.equal(current.pose.scale, 'unit-baseline-gauge-not-metres');
  assert.equal(current.pose.metricScale, null); assert.equal(current.pose.walkingHeadingRad, null);
  assert.equal(current.pose.conditionalGeometryOnly, true);
  assert.throws(() => createStreamingCameraTracker({ ...STREAM_CONFIG, verifiedSeed: {} }));
});
