import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOrdinalMonocularInitializer, solveTwoView } from './initializer.mjs';
import { svd } from './linalg.mjs';
import { CONFIG, frame, scene } from '../ordinal-monocular-vo/fixtures.mjs';

test('the actual vendored SVD decomposes a known matrix without native libraries', () => {
  const result = svd([3, 0, 0, 0, 2, 0, 0, 0, 1], 3, 3);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(result.s[i] - [3, 2, 1][i]) < 1e-6);
});
test('nonplanar parallax recovers actual analytic camera motion up to a unit scale gauge', () => {
  const s = scene(), result = solveTwoView(s.pairs, CONFIG.model);
  assert.equal(result.accepted, true, result.reason); assert.ok(result.points.length >= 24);
  assert.equal(result.checks.poseSupportCounts.length, 4);
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(result.currentFromAnchor.R[i]-s.R[i]) < .003);
  const length = Math.hypot(...s.t), recovered = result.currentFromAnchor.t;
  assert.ok(recovered.reduce((v, x, i) => v+x*s.t[i]/length, 0) > .999);
  for (const point of result.points) {
    assert.ok(point.positionInAnchorCamera[2] > 0); assert.ok(point.reprojectionPx <= 2); assert.ok(Number.isFinite(point.parallaxDeg));
  }
});
for (const [name, options] of [['static', { staticScene: true }], ['pure rotation', { rotationOnly: true }],
  ['planar translation', { planar: true }], ['insufficient parallax', { smallBaseline: true }]]) {
  test(`${name} cannot authorize a translational seed`, () => assert.equal(solveTwoView(scene(options).pairs, CONFIG.model).accepted, false));
}
test('spatially collapsed observations cannot create a finite-looking map', () => {
  const pairs = Array.from({ length: 40 }, (_, id) => ({ id, a: [100+id*5, 240], b: [110+id*5, 240] }));
  assert.equal(solveTwoView(pairs, CONFIG.model).accepted, false);
});
test('bounded RANSAC retains genuine geometry while excluding mismatched correspondences', () => {
  const s = scene(), pairs = s.pairs.map((p, i) => ({ ...p, b: i < 12 ? s.current[(i+5)%12].point : p.b }));
  const result = solveTwoView(pairs, CONFIG.model, 5); assert.equal(result.accepted, true, result.reason);
  assert.ok(result.checks.essentialInliers < pairs.length); assert.ok(result.checks.essentialInliers >= 24);
});
test('unrelated image correspondences cannot become a map merely by being finite', () => {
  const s = scene(), pairs = s.pairs.map((p, i) => ({ ...p, b: [40+(i*137%560), 30+(i*199%410)] }));
  assert.equal(solveTwoView(pairs, CONFIG.model).accepted, false);
});
test('deterministic bounds give identical decisions for identical current/past inputs', () => {
  const s = scene(); assert.deepEqual(solveTwoView(s.pairs, CONFIG.model, 91), solveTwoView(s.pairs, CONFIG.model, 91));
});
test('mismatches cannot dilute the planar explanation of genuine inlier support', () => {
  const s = scene({ planar: true }), pairs = s.pairs.map((p, i) => ({ ...p, b: i < 12 ? [40+(i*137%560), 30+(i*199%410)] : p.b }));
  assert.equal(solveTwoView(pairs, CONFIG.model, 5).accepted, false);
});
test('one proposal is current-frame bound, arbitrary camera geometry, and never a metric/up/floor claim', () => {
  const init = createOrdinalMonocularInitializer(CONFIG), s = scene();
  const first = init.accept(frame(init.modelKey, s.anchor)); assert.equal(first.proposal, null);
  const result = init.accept(frame(init.modelKey, s.current, 2)); assert.equal(result.phase, 'completed', result.reason);
  assert.equal(result.proposal.anchor.readOrdinal, 0); assert.equal(result.proposal.current.readOrdinal, 1);
  assert.equal(result.proposal.scale, 'unit-baseline-gauge-not-metres'); assert.equal(result.proposal.requiresActualVOSeedConsumption, true);
  for (const key of ['metricPose', 'positionM', 'physicalUp', 'walkingHeadingRad', 'captureClock', 'nativeFrameId']) assert.equal(result[key], null);
  assert.equal(result.calibrationQualified, false); assert.equal(result.translationScaleQualified, false); assert.equal(result.visualMapReady, false);
  assert.ok(Object.isFrozen(result.proposal.points[0].positionInAnchorCamera));
  const later = init.accept(frame(init.modelKey, s.current, 3)); assert.equal(later.proposal, null); assert.equal(later.phase, 'completed');
});
test('short prefixes and full inputs emit the same prefix decision without future peeking', () => {
  const s = scene(), a = createOrdinalMonocularInitializer(CONFIG), b = createOrdinalMonocularInitializer(CONFIG);
  const p0 = frame(a.modelKey, s.anchor), p1 = frame(a.modelKey, s.current, 2);
  assert.deepEqual(a.accept(p0), b.accept(p0)); const short = a.accept(p1), fullPrefix = b.accept(p1);
  b.accept(frame(b.modelKey, s.current, 3)); assert.deepEqual(short, fullPrefix);
});
test('failed current ownership is sticky and does not accept a restored frame', () => {
  const s = scene(), init = createOrdinalMonocularInitializer(CONFIG); init.accept(frame(init.modelKey, s.anchor));
  const bad = frame(init.modelKey, s.current, 2); bad.ownerEpoch = 'foreign';
  assert.equal(init.accept(bad).phase, 'failed'); assert.equal(init.accept(frame(init.modelKey, s.current, 2)).proposal, null);
});
test('explicit close suppresses later proposals without claiming backend disposal', () => {
  const init = createOrdinalMonocularInitializer(CONFIG), s = scene(); init.accept(frame(init.modelKey, s.anchor)); init.close();
  assert.equal(init.accept(frame(init.modelKey, s.current, 2)).phase, 'retired'); assert.equal(init.snapshot().visualMapReady, false);
});
test('software read budget stays bounded without inventing elapsed capture time', () => {
  const init = createOrdinalMonocularInitializer(CONFIG);
  let result; for (let n = 1; n <= 17; n++) result = init.accept(frame(init.modelKey, [], n));
  assert.equal(result.phase, 'retired'); assert.equal(result.reason, 'bootstrap-frame-budget'); assert.equal(result.proposal, null);
  assert.equal(result.receivedCalls, 17); assert.equal(result.acceptedRequests, 16);
});
